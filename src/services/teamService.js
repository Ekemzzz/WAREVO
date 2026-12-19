// ---------------------------------------------------------------------------
// Team — who is in this workspace, what they may reach, and who may say so.
//
// This module is the access-control authority on the client side, and the
// migration is the same authority inside PostgreSQL. That duplication is the
// point: the interface hides what cannot be done, the service refuses it anyway,
// and the row level security policy refuses it even if somebody calls the API
// directly with an anon key and a hand-built request. A permission check that only
// exists in React is a loading state, not a control — so nothing in this file is
// trusted by anything that guards a write, and no page is trusted to have asked.
//
// A membership row is the unit of everything. It carries the email, the role and
// any per-person overrides; the capability set is *derived* from it on every read
// by `effectivePermissions()`, never stored, so changing what a Manager covers
// cannot leave twelve stale rows behind. An invitation is the same row in an
// earlier state, which is why answering one turns an offer into a member without a
// second record being created — and why the row is not yet a member while it is
// outstanding, revoked or aged out. `isOffer()` is what every read asks.
//
// Two adapters, same rows: `business_members` when Supabase is configured, and a
// browser register in demo mode that `limits` describes honestly.
// ---------------------------------------------------------------------------

import { teamMembers as seedMembers } from '@/data/mockData'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import {
  getBusinessId,
  getCurrentUser,
  getSessionCapabilities,
  getSessionMembership,
  getSessionSnapshot,
  requireBusiness,
} from '@/services/sessionService'
import { createEmitter } from '@/utils/emitter'
import { EMAIL_PATTERN } from '@/utils/settings'
import {
  ALWAYS_GRANTED,
  INVITE_TTL_DAYS,
  MEMBER_STATUSES,
  PERMISSION_KEYS,
  assignableRoles,
  can,
  canAssignRole,
  canEditPermissions,
  canRemoveMember,
  canTouchMember,
  describeRoleChange,
  effectivePermissions,
  invitationState,
  inviteExpiresAt,
  isOffer,
  isRole,
  ownersOn,
  resendWindow,
  roleLabel,
  sortMembers,
  summarizeTeam,
  teamLimits,
} from '@/utils/team'

const TABLE = 'business_members'
const STORAGE_PREFIX = 'warevo:team:v1'
const ACTIVITY_LIMIT = 40

const READ_LATENCY_MS = 430
const WRITE_LATENCY_MS = 380

/**
 * Refusal raised when the actor's role does not cover the call. Pages show its
 * message rather than deciding for themselves whether it was allowed, so a
 * screen cannot be more generous than the register.
 */
export class PermissionError extends Error {
  constructor(message = 'Your role does not allow that.') {
    super(message)
    this.name = 'PermissionError'
  }
}

/** Refusal raised for a roster edit that is well-intentioned but impossible. */
export class TeamValidationError extends Error {
  constructor(message, fields = {}) {
    super(message)
    this.name = 'TeamValidationError'
    this.fields = fields
  }
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const trimmed = (value) => {
  const given = String(value ?? '').trim()
  return given ? given : null
}
const lower = (value) => String(value ?? '').trim().toLowerCase()

function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  return `mem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * The legacy roster, mapped onto the four roles.
 *
 * `mockData.teamMembers` predates this vocabulary ('Admin', 'Inventory Manager',
 * 'Sales Clerk', 'Viewer'), and Ada Retail Group's own account is the workspace,
 * so it seeds the Owner row. The overrides on the former Viewer are kept visible
 * rather than folded into a role: a read-only account is a genuine case, and it is
 * what a permission override exists for.
 */
const LEGACY_ROLES = {
  Admin: 'administrator',
  'Inventory Manager': 'manager',
  'Warehouse Staff': 'staff',
  'Sales Clerk': 'staff',
  Viewer: 'staff',
}

const READ_ONLY_RESTRICTIONS = ['stock.record', 'sales.record', 'purchases.receive']

function seedRows(businessId) {
  const rows = seedMembers.map((member, index) => {
    const role = member.name === getCurrentUser()?.name ? 'owner' : LEGACY_ROLES[member.role] ?? 'staff'
    const invited = member.status === 'invited'
    const invitedAt = invited ? new Date(Date.now() - 4 * 86400000).toISOString() : null
    return {
      id: `seed-${businessId}-${member.id}`,
      businessId,
      userId: null,
      name: member.name,
      email: lower(member.email),
      role,
      status: invited ? 'invited' : member.status,
      grants: [],
      restrictions: role === 'staff' && member.role === 'Viewer' ? [...READ_ONLY_RESTRICTIONS] : [],
      legacyRole: member.role,
      invitedAt,
      expiresAt: invitedAt ? inviteExpiresAt(invitedAt)?.toISOString() ?? null : null,
      lastActive: member.lastActive === '—' ? null : member.lastActive,
      note: null,
      addedAt: invitedAt ?? new Date(Date.now() - (8 - index) * 86400000).toISOString(),
    }
  })

  // One row from another workspace, so the tenant filter is proved by a count on
  // the page rather than asserted in a comment. It is never rendered.
  rows.push({
    id: 'seed-other-tenant-1',
    businessId: 'biz_other_retail',
    userId: null,
    name: 'Priya Raman',
    email: 'priya@otherretail.example',
    role: 'manager',
    status: 'active',
    grants: [],
    restrictions: [],
    legacyRole: null,
    invitedAt: null,
    expiresAt: null,
    lastActive: 'Nov 28, 2026',
    note: null,
    addedAt: new Date(Date.now() - 20 * 86400000).toISOString(),
  })
  return rows
}

// ---- Live roster ---------------------------------------------------------

let members = []
let activity = []
let loadedFor = null
let syncFailure = null
let scopedOut = 0

function ensureLoaded() {
  const id = getBusinessId()
  if (!id) {
    members = []
    activity = []
    loadedFor = null
    return false
  }
  if (loadedFor === id) return true
  loadedFor = id
  syncFailure = null
  const stored = isSupabaseConfigured ? null : readStorage(id)
  members = stored?.members?.length ? stored.members : seedRows(id)
  activity = stored?.activity ?? []
  // The count the page quotes: rows this session may see but must never touch.
  scopedOut = members.filter((row) => row.businessId !== id).length
  return true
}

/** Session identity → the row that answers for it. Matched on email, not on name. */
function sessionEmail() {
  const user = getCurrentUser()
  return lower(user?.email ?? user?.business?.email) || null
}

function markSelf(row) {
  const email = sessionEmail()
  const isSelf = Boolean(email) && lower(row.email) === email
  return { ...row, isSelf, capabilities: effectivePermissions(row).list }
}

function visible() {
  return members.filter((row) => row.businessId === getBusinessId())
}

// ---- Capability answers --------------------------------------------------

/** The actor's own membership row, or null when the roster does not know them. */
export function getActor() {
  // A signed-in session's own row outranks the demo roster, and it is the row the database
  // chose to return under row level security rather than one this module matched on a string.
  // `capabilities` comes from `member_permissions()` — the same function the policies call —
  // so the interface cannot claim a reach that PostgreSQL would refuse. Deriving it here from
  // the JavaScript role table would be a second answer to one question, and the two would
  // drift the first time a bundle changed.
  if (getSessionSnapshot().status === 'active') {
    const live = getSessionMembership()
    if (live) {
      return {
        id: live.id,
        businessId: live.businessId,
        userId: null,
        name: live.fullName,
        email: lower(live.email),
        role: live.role,
        status: live.status,
        grants: live.grants,
        restrictions: live.restrictions,
        legacyRole: null,
        invitedAt: null,
        expiresAt: null,
        lastActive: null,
        note: null,
        addedAt: null,
        isSelf: true,
        capabilities: getSessionCapabilities(),
      }
    }
  }

  if (!ensureLoaded()) return null
  const email = sessionEmail()
  if (!email) return null
  const row = visible().find((candidate) => lower(candidate.email) === email && candidate.status === 'active')
  return row ? markSelf(row) : null
}

/** Every capability the actor holds right now, as a list the UI can read. */
export function getCapabilities() {
  const actor = getActor()
  return actor
    ? effectivePermissions(actor)
    : { role: null, list: [], carries: [], added: [], removed: [], has: () => false }
}

/**
 * The one question every guarded write asks.
 *
 * A suspended or invited row holds nothing even when its role would: access is a
 * property of the membership's status as much as of its role.
 */
export function canNow(permission) {
  const actor = getActor()
  return Boolean(actor) && can(actor, permission)
}

export { can }

// ---- Payload -------------------------------------------------------------

function payload(now = new Date()) {
  const rows = visible().map(markSelf)
  const sorted = sortMembers(rows)
  // Offers and seats are one question asked in one place: a row that is still an invitation, or
  // that was cancelled or aged out, is not somebody who belongs to the workspace.
  const offers = sorted.filter((row) => isOffer(row))
  const stats = summarizeTeam(rows, now)
  const actor = getActor()
  const capabilities = effectivePermissions(actor ?? { role: 'staff' })

  return {
    members: sorted.filter((row) => !isOffer(row)),
    invites: offers.map((row) => ({ ...row, invitation: invitationState(row, now) })),
    actor,
    capabilities: capabilities.list,
    canInvite: Boolean(actor) && can(actor, 'team.invite') && actor.status === 'active',
    canManageTeam: Boolean(actor) && can(actor, 'team.manage') && actor.status === 'active',
    canRemove: Boolean(actor) && can(actor, 'team.remove') && actor.status === 'active',
    roleOptions: assignableRoles(actor ?? { role: 'staff' }).map((role) => ({
      value: role.value,
      label: role.label,
      blurb: role.blurb,
    })),
    // The invite picker drops Owner once the workspace has one: handing the Owner role
    // over is an act on an existing row, never a way of adding a second supervisor.
    inviteRoleOptions: assignableRoles(actor ?? { role: 'staff' })
      .filter((role) => role.value !== 'owner' || ownersOn(rows).length === 0)
      .map((role) => ({ value: role.value, label: role.label, blurb: role.blurb })),
    stats,
    activity: [...activity],
    business: requireBusinessSafe(),
    scopedOut,
    persistedIn: isSupabaseConfigured ? 'PostgreSQL' : 'this browser',
    source: isSupabaseConfigured ? 'supabase' : 'demo',
    limits: teamLimits({
      actor,
      supabaseConfigured: isSupabaseConfigured,
      members: rows,
      failures: syncFailure ? [syncFailure] : [],
    }),
    fetchedAt: now.toISOString(),
  }
}

function requireBusinessSafe() {
  const id = getBusinessId()
  const user = getCurrentUser()
  return id ? { id, name: user?.business?.name ?? null } : null
}

/** Invitation states are never stored: the clock derives them on every read. */
export async function fetchTeam() {
  await delay(READ_LATENCY_MS)
  const id = getBusinessId()
  if (!id) {
    return {
      ...payload(),
      members: [],
      invites: [],
      limits: ['No business is on this session, so there is no team to manage.'],
    }
  }
  ensureLoaded()
  if (isSupabaseConfigured) {
    const remote = await loadFromDb()
    if (remote) members = remote
  }
  writeStorage()
  return payload()
}

// ---- Persistence: PostgreSQL --------------------------------------------

function toDb(row) {
  return {
    id: row.id,
    business_id: row.businessId,
    user_id: row.userId,
    email: row.email,
    full_name: row.name,
    role: row.role,
    status: row.status,
    grants: row.grants ?? [],
    restrictions: row.restrictions ?? [],
    invited_at: row.invitedAt,
    expires_at: row.expiresAt,
    last_seen_at: row.lastActive instanceof Date ? row.lastActive.toISOString() : null,
    note: row.note,
  }
}

function fromDb(data) {
  if (!data) return null
  return {
    id: String(data.id),
    businessId: data.business_id,
    userId: data.user_id ?? null,
    name: data.full_name ?? data.email ?? 'A member',
    email: lower(data.email),
    role: isRole(data.role) ? data.role : 'staff',
    status: MEMBER_STATUSES[data.status] ? data.status : 'invited',
    grants: Array.isArray(data.grants) ? data.grants.filter((key) => PERMISSION_KEYS.includes(key)) : [],
    restrictions: Array.isArray(data.restrictions)
      ? data.restrictions.filter((key) => PERMISSION_KEYS.includes(key) && !ALWAYS_GRANTED.includes(key))
      : [],
    legacyRole: null,
    invitedAt: data.invited_at ?? null,
    expiresAt: data.expires_at ?? null,
    lastActive: data.last_seen_at ?? null,
    note: data.note ?? null,
    addedAt: data.invited_at ?? data.created_at ?? new Date().toISOString(),
  }
}

function pushUpsert(row) {
  if (!isSupabaseConfigured || !supabase) return
  supabase
    .from(TABLE)
    .upsert(toDb(row), { onConflict: 'id' })
    .then(({ error }) => {
      if (error) syncFailure = error.message
    })
}

function pushDelete(id) {
  if (!isSupabaseConfigured || !supabase) return
  supabase
    .from(TABLE)
    .delete()
    .eq('id', id)
    .then(({ error }) => {
      if (error) syncFailure = error.message
    })
}

async function loadFromDb() {
  const id = getBusinessId()
  if (!id || !supabase) return null
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('business_id', id)
    .order('invited_at', { ascending: false })
  if (error) {
    syncFailure = error.message
    return null
  }
  syncFailure = null
  const mine = (data ?? []).map(fromDb).filter(Boolean)
  // A server that knows nobody is not a server that knows the workspace has
  // nobody: the demo roster stays visible so the screen still has something to
  // explain, and `limits` says which of the two the user is looking at.
  return mine.length ? mine : null
}

// ---- Persistence: demo register -----------------------------------------

function storageKeyFor(id) {
  return `${STORAGE_PREFIX}:${id}`
}

function readStorage(id) {
  try {
    const raw = window.localStorage.getItem(storageKeyFor(id))
    const parsed = raw ? JSON.parse(raw) : null
    return parsed && Array.isArray(parsed.members) ? parsed : null
  } catch (error) {
    if (import.meta.env.DEV) console.warn('[WAREVO] the stored roster could not be read', error)
    return null
  }
}

function writeStorage() {
  if (isSupabaseConfigured) return
  const id = getBusinessId()
  if (!id) return
  try {
    window.localStorage.setItem(storageKeyFor(id), JSON.stringify({ members, activity }))
  } catch (error) {
    syncFailure = 'This browser refused to store the roster change.'
    if (import.meta.env.DEV) console.warn('[WAREVO] the roster could not be stored locally', error)
  }
}

// ---- The audit of the roster --------------------------------------------

function logActivity(entry) {
  activity = [
    {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toISOString(),
      // The membership row the write was gated on signs the entry, so the roster's audit and
      // the settings change log name the same hand — and an entry is never attributed to a
      // display name that the roster has no row for.
      actor: getActor()?.name ?? getCurrentUser()?.name ?? 'Somebody',
      ...entry,
    },
    ...activity,
  ].slice(0, ACTIVITY_LIMIT)
}

const changed = createEmitter({ label: 'team listener' })

/** The roster changed: re-read it. Hooks use this instead of patching local rows. */
export function onTeamChange(handler) {
  return changed.subscribe(handler)
}

// ---- Writes --------------------------------------------------------------

const mutate = (produce) =>
  new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        // requireBusiness() is the same guard every other register runs: a row
        // filed under nobody is nobody's record and must not be written at all.
        requireBusiness()
        resolve(produce())
      } catch (error) {
        reject(error)
      }
    }, WRITE_LATENCY_MS)
  })

function requireActor(permission, what) {
  const actor = getActor()
  if (!actor) {
    throw new PermissionError(
      'No membership row on this session answers for you, so nothing can be checked. Until one exists the roster is read-only.',
    )
  }
  if (actor.status !== 'active') {
    throw new PermissionError('This account is not active on the roster, so it cannot change the team.')
  }
  if (!can(actor, permission)) {
    throw new PermissionError(`Your role does not include ${what}.`)
  }
  return actor
}

const find = (id) => {
  const row = members.find((candidate) => String(candidate.id) === String(id))
  return row ? markSelf(row) : null
}

/** Adds a person to the workspace in the invited state. */
export function inviteMember(input = {}) {
  return mutate(() => {
    const actor = requireActor('team.invite', 'inviting staff')
    const email = lower(input.email)
    const errors = {}
    if (!email) errors.email = 'An invitation is addressed to somebody.'
    else if (!EMAIL_PATTERN.test(email)) errors.email = 'That does not look like an email address.'
    const taken = visible().some((row) => lower(row.email) === email && row.status !== 'revoked')
    if (email && taken) errors.email = 'That address is already on the roster.'
    const role = isRole(input.role) ? input.role : null
    if (!role) errors.role = 'Pick one of the four roles.'
    if (Object.keys(errors).length) throw new TeamValidationError('The invitation is not ready.', errors)

    const grant = canAssignRole(actor, role)
    if (!grant.ok) throw new TeamValidationError(grant.reason, { role: grant.reason })
    // The same rule `assignRole` states, and the same one the migration enforces with
    // a partial unique index: inviting a second Owner is not granting a wider role,
    // it is making the workspace unsupervisable.
    if (role === 'owner' && ownersOn(visible()).length > 0) {
      throw new TeamValidationError(
        'This workspace already has an Owner. Hand the role over from the roster instead of inviting a second one.',
        { role: 'Only one Owner at a time.' },
      )
    }

    const now = new Date()
    const row = {
      id: newId(),
      businessId: getBusinessId(),
      userId: null,
      name: trimmed(input.name) ?? email.split('@')[0],
      email,
      role,
      status: 'invited',
      grants: [],
      restrictions: [],
      legacyRole: null,
      invitedAt: now.toISOString(),
      expiresAt: inviteExpiresAt(now)?.toISOString() ?? null,
      lastActive: null,
      note: trimmed(input.note),
      addedAt: now.toISOString(),
    }
    members = [row, ...members]
    writeStorage()
    pushUpsert(row)
    logActivity({ action: 'invited', target: row.email, role, detail: `as ${roleLabel(role)}` })
    changed.emit({ kind: 'invite', id: row.id })
    return { member: markSelf(row), ...payload() }
  })
}

/** Sends the same offer again, with a fresh clock. */
export function resendInvite(id) {
  return mutate(() => {
    requireActor('team.invite', 'inviting staff')
    const row = find(id)
    if (!row) throw new TeamValidationError('That invitation is no longer on the roster.')
    const window = resendWindow(row)
    if (!window.ok) throw new TeamValidationError(window.reason)

    const now = new Date()
    const next = {
      ...row,
      status: 'invited',
      invitedAt: now.toISOString(),
      expiresAt: inviteExpiresAt(now)?.toISOString() ?? null,
    }
    members = members.map((candidate) => (candidate.id === row.id ? next : candidate))
    writeStorage()
    pushUpsert(next)
    logActivity({ action: 're-sent an invitation to', target: next.email, role: next.role, detail: `for ${INVITE_TTL_DAYS} more days` })
    changed.emit({ kind: 'resend', id: next.id })
    return { member: markSelf(next), ...payload() }
  })
}

/** Cancels an outstanding offer without creating a member. */
export function revokeInvite(id) {
  return mutate(() => {
    requireActor('team.manage', 'revoking an invitation')
    const row = find(id)
    if (!row) throw new TeamValidationError('That invitation is no longer on the roster.')
    if (row.status !== 'invited') throw new TeamValidationError('Only an outstanding invitation can be revoked.')

    const next = { ...row, status: 'revoked' }
    members = members.map((candidate) => (candidate.id === row.id ? next : candidate))
    writeStorage()
    pushUpsert(next)
    logActivity({ action: 'revoked the invitation for', target: next.email, role: next.role, detail: null })
    changed.emit({ kind: 'revoke', id: next.id })
    return { member: markSelf(next), ...payload() }
  })
}

/** Moves a member to another role, with the capability delta recorded. */
export function assignRole(id, role) {
  return mutate(() => {
    const actor = requireActor('team.manage', 'assigning roles')
    const row = find(id)
    if (!row) throw new TeamValidationError('That member is not on the roster.')
    if (!isRole(role)) throw new TeamValidationError('That role does not exist.', { role: 'That role does not exist.' })

    const touch = canTouchMember(actor, row)
    if (!touch.ok) throw new PermissionError(touch.reason)
    const grant = canAssignRole(actor, role)
    if (!grant.ok) throw new TeamValidationError(grant.reason, { role: grant.reason })
    if (role === 'owner' && ownersOn(visible()).some((candidate) => candidate.id !== row.id)) {
      throw new TeamValidationError(
        'This workspace already has an Owner. Take the Owner role off them before giving it to somebody else.',
        { role: 'Only one Owner at a time.' },
      )
    }

    const next = { ...row, role, roleChangedAt: new Date().toISOString() }
    members = members.map((candidate) => (candidate.id === row.id ? next : candidate))
    writeStorage()
    pushUpsert(next)
    const summary = describeRoleChange(row.role, role)
    logActivity({ action: 'changed the role of', target: next.email, role, detail: `to ${roleLabel(role)}` })
    changed.emit({ kind: 'role', id: next.id })
    return { member: markSelf(next), summary, ...payload() }
  })
}

/** Per-member overrides on top of the role bundle. */
export function setPermissions(id, { grants = [], restrictions = [] } = {}) {
  return mutate(() => {
    const actor = requireActor('team.manage', 'changing permissions')
    const row = find(id)
    if (!row) throw new TeamValidationError('That member is not on the roster.')
    const edit = canEditPermissions(actor, row)
    if (!edit.ok) throw new PermissionError(edit.reason)

    const clean = (list) => [...new Set((Array.isArray(list) ? list : []).filter((key) => PERMISSION_KEYS.includes(key)))]
    const nextGrants = clean(grants)
    const nextRestrictions = clean(restrictions).filter((key) => !ALWAYS_GRANTED.includes(key))
    const next = {
      ...row,
      grants: nextGrants,
      restrictions: nextRestrictions,
      permissionsChangedAt: new Date().toISOString(),
    }
    members = members.map((candidate) => (candidate.id === row.id ? next : candidate))
    writeStorage()
    pushUpsert(next)
    logActivity({
      action: 'adjusted the permissions of',
      target: next.email,
      role: next.role,
      detail: `+${nextGrants.length} granted, ${nextRestrictions.length} withheld`,
    })
    changed.emit({ kind: 'permissions', id: next.id })
    return { member: markSelf(next), ...payload() }
  })
}

/** Stops or restarts access. The row stays: so does everything they recorded. */
export function setMemberStatus(id, status) {
  return mutate(() => {
    const actor = requireActor('team.manage', 'changing access')
    const row = find(id)
    if (!row) throw new TeamValidationError('That member is not on the roster.')
    if (!MEMBER_STATUSES[status]) throw new TeamValidationError('That status does not exist.')
    // The roster moves a seat between two states only. The other three statuses describe an
    // offer and are written by the invitation flow, never by hand: an active member cannot be
    // demoted into "never joined", which is what turning them back into an invitation claims.
    if (!['active', 'suspended'].includes(status)) {
      throw new TeamValidationError('Access is either in force or stopped. The other statuses belong to invitations, not to the roster.')
    }
    const touch = canTouchMember(actor, row)
    if (!touch.ok) throw new PermissionError(touch.reason)
    // `canTouchMember` has already refused an offer row, so what is left here is a seat being
    // stopped or restarted. Without the guard, `team.manage` would be enough to mint a member out
    // of an address that never answered, and the roster would then claim that person had joined:
    // the migration refuses the same promotion unless an account is linked to the row, because
    // signing in is what acceptance is.
    if (row.isSelf && status === 'suspended') {
      throw new TeamValidationError('Suspending your own account would lock you out mid-task.')
    }
    if (row.role === 'owner' && status === 'suspended') {
      throw new TeamValidationError('The Owner cannot be suspended. Hand the workspace over first.')
    }

    const next = { ...row, status }
    members = members.map((candidate) => (candidate.id === row.id ? next : candidate))
    writeStorage()
    pushUpsert(next)
    logActivity({
      action: status === 'suspended' ? 'suspended' : 'reactivated',
      target: next.email,
      role: next.role,
      detail: null,
    })
    changed.emit({ kind: 'status', id: next.id })
    return { member: markSelf(next), ...payload() }
  })
}

/** Takes a person out of the workspace for good. */
export function removeMember(id) {
  return mutate(() => {
    const actor = requireActor('team.remove', 'removing members')
    const row = find(id)
    if (!row) throw new TeamValidationError('That member is not on the roster.')
    const verdict = canRemoveMember(actor, row, visible())
    if (!verdict.ok) throw new TeamValidationError(verdict.reason)

    members = members.filter((candidate) => candidate.id !== row.id)
    writeStorage()
    pushDelete(row.id)
    logActivity({ action: 'removed', target: row.email, role: row.role, detail: 'from the workspace' })
    changed.emit({ kind: 'remove', id: row.id })
    return { removed: row, note: `Records ${row.name || row.email} created stay in the ledger under their name.`, ...payload() }
  })
}

/** What the roster did to whom, newest first. Derived from writes, never typed. */
export function teamActivity(limit = 6) {
  if (!ensureLoaded()) return []
  return activity.slice(0, limit)
}

/** Facets for the roster's filters, from the rows that exist. */
export function teamFacets() {
  const rows = visible()
  return {
    roles: [...new Set(rows.map((row) => row.role))].filter(isRole),
    statuses: [...new Set(rows.map((row) => row.status))].filter((status) => MEMBER_STATUSES[status]),
  }
}
