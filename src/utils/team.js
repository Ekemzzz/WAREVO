// ---------------------------------------------------------------------------
// Team vocabulary: roles, capabilities and the guards that decide who may act.
//


import { parseDate } from '@/utils/date'


//  The four roles. `rank` orders them (0 is highest) so "may this actor change
//  that member" and "list the owner first" both read one number instead of each
//  component inventing an order.
 
export const ROLES = {
  owner: {
    value: 'owner',
    label: 'Owner',
    short: 'Owner',
    plural: 'Owners',
    rank: 0,
    tone: 'amber',
    blurb: 'The account that owns this workspace. Cannot be removed or demoted by anybody else.',
    scope: 'Everything, including the administrators and the workspace itself.',
  },
  administrator: {
    value: 'administrator',
    label: 'Administrator',
    short: 'Admin',
    plural: 'Administrators',
    rank: 1,
    tone: 'accent',
    blurb: 'Runs the workspace: settings, team, stock, money and reports.',
    scope: 'Every capability. Only an Owner may appoint, change or remove an Administrator.',
  },
  manager: {
    value: 'manager',
    label: 'Manager',
    short: 'Manager',
    plural: 'Managers',
    rank: 2,
    tone: 'teal',
    blurb: 'Day to day control of the operation: catalogue, documents, suppliers and reporting.',
    scope: 'Everything except the workspace settings and the team.',
  },
  staff: {
    value: 'staff',
    label: 'Staff',
    short: 'Staff',
    // The one role whose plural is the same word: "Staffs" is not a thing this app
    // should ever print beside a number.
    plural: 'Staff',
    rank: 3,
    tone: 'sky',
    blurb: 'Records what happened at the counter and on the shelf.',
    scope: 'Stock movements, sales and receipts. No prices of their own, no team, no settings.',
  },
}

export const ROLE_LIST = Object.values(ROLES)
export const ROLE_VALUES = ROLE_LIST.map((role) => role.value)

/**
 * Every capability the app can actually grant, grouped the way the workspace is
 * navigated so the matrix reads like the sidebar rather than a hash table.
 */
export const PERMISSION_GROUPS = [
  {
    key: 'workspace',
    label: 'Workspace',
    permissions: [
      { key: 'workspace.view', label: 'Open the workspace', hint: 'Read the dashboard and any list their role reaches.' },
    ],
  },
  {
    key: 'catalogue',
    label: 'Catalogue',
    permissions: [
      { key: 'products.view', label: 'View products', hint: 'Browse the catalogue, stock and prices.' },
      { key: 'products.manage', label: 'Create and edit products', hint: 'Add a SKU, change its details, archive it.' },
      { key: 'categories.manage', label: 'Manage categories', hint: 'The master that labels the catalogue.' },
    ],
  },
  {
    key: 'stock',
    label: 'Stock',
    permissions: [
      { key: 'stock.record', label: 'Record stock movements', hint: 'Adjustments, transfers, counts, write-offs and reversals.' },
    ],
  },
  {
    key: 'sales',
    label: 'Sales',
    permissions: [
      { key: 'sales.record', label: 'Record sales', hint: 'Issue an invoice and take payment.' },
      { key: 'sales.refund', label: 'Refund and return stock', hint: 'Money back and the units returned to the shelf.' },
    ],
  },
  {
    key: 'purchasing',
    label: 'Purchasing',
    permissions: [
      { key: 'purchases.manage', label: 'Raise and place purchase orders', hint: 'Order sheets, including cancelling one.' },
      { key: 'purchases.receive', label: 'Book in a delivery', hint: 'A goods receipt posts the units to the ledger.' },
    ],
  },
  {
    key: 'suppliers',
    label: 'Suppliers',
    permissions: [
      { key: 'suppliers.manage', label: 'Manage suppliers', hint: 'The supplier directory and its terms.' },
    ],
  },
  {
    key: 'insight',
    label: 'Reports',
    permissions: [
      { key: 'reports.view', label: 'View reports', hint: 'Every analytics tab and figure.' },
      { key: 'reports.export', label: 'Export and print reports', hint: 'CSV of the snapshot and the printed document.' },
    ],
  },
  {
    key: 'alerts',
    label: 'Alerts',
    permissions: [
      { key: 'notifications.acknowledge', label: 'Acknowledge alerts', hint: 'Mark notifications read in the centre and the bell.' },
    ],
  },
  {
    key: 'administration',
    label: 'Administration',
    permissions: [
      { key: 'settings.manage', label: 'Change workspace settings', hint: 'Profile, logo, currency, time zone, alert routing.' },
      { key: 'team.invite', label: 'Invite staff', hint: 'Add a person to this workspace with a role.' },
      { key: 'team.manage', label: 'Assign roles and permissions', hint: 'Change what an existing member may reach.' },
      { key: 'team.remove', label: 'Remove members', hint: 'Take a person out of the workspace.' },
    ],
  },
]

export const PERMISSION_LIST = PERMISSION_GROUPS.flatMap((group) =>
  group.permissions.map((permission) => ({ ...permission, group: group.key, groupLabel: group.label })),
)

export const PERMISSION_KEYS = PERMISSION_LIST.map((permission) => permission.key)

/** The one capability nothing may take away: without it the app is a blank page. */
export const ALWAYS_GRANTED = ['workspace.view']

/**
 * What each role holds by default. Owner and Administrator carry the same
 * capabilities — the difference between them is not reach but *who may change
 * whom*, which `canTouchMember` and `canAssignRole` enforce.
 */
const OPERATIONS = [
  'workspace.view',
  'products.view',
  'products.manage',
  'categories.manage',
  'stock.record',
  'sales.record',
  'sales.refund',
  'purchases.manage',
  'purchases.receive',
  'suppliers.manage',
  'reports.view',
  'reports.export',
  'notifications.acknowledge',
]

const STAFF_BUNDLE = [
  'workspace.view',
  'products.view',
  'stock.record',
  'sales.record',
  'purchases.receive',
  'notifications.acknowledge',
]

export const ROLE_BUNDLES = {
  owner: PERMISSION_KEYS,
  administrator: PERMISSION_KEYS,
  manager: OPERATIONS,
  staff: STAFF_BUNDLE,
}

export const isRole = (value) => Object.prototype.hasOwnProperty.call(ROLES, value)
export const roleLabel = (value) => ROLES[value]?.label ?? 'No role on file'
export const roleRank = (value) => ROLES[value]?.rank ?? 99
export const permissionLabel = (key) =>
  PERMISSION_LIST.find((permission) => permission.key === key)?.label ?? key

/** The capabilities a role carries on its own, before any override. */
export function rolePermissions(role) {
  return [...(ROLE_BUNDLES[isRole(role) ? role : 'staff'] ?? [])]
}

/**
 * Only an active row carries reach.
 *
 * `current_business_id()` and `member_permissions()` in the migration both filter on the status
 * column, so an invited, expired, revoked or suspended row is refused inside PostgreSQL whatever
 * its role says. The client has to arrive at the same answer: a roster that displayed reach the
 * database would not honour would be a number nobody could act on.
 */
export function holdsAccess(member) {
  return member?.status === 'active'
}

/**
 * A member's real capabilities: the role bundle, plus what they were granted on
 * top, minus what was taken away. `workspace.view` cannot be removed — a member
 * who cannot open the workspace should be removed instead of restricted, and a
 * half-disabled account is the kind of state nobody can debug.
 *
 * `list` is what is *in force* right now, so it is empty for a row that does not hold
 * access; `carries` is what the same row would hold the moment it did, which is what the
 * permission matrix edits. Both are derived on every read, never stored.
 */
export function effectivePermissions(member) {
  const role = isRole(member?.role) ? member.role : 'staff'
  const base = new Set(ROLE_BUNDLES[role])
  const grants = listed(member?.grants)
  const restrictions = listed(member?.restrictions)

  grants.forEach((key) => base.add(key))
  restrictions.forEach((key) => {
    if (!ALWAYS_GRANTED.includes(key)) base.delete(key)
  })

  const carries = PERMISSION_KEYS.filter((key) => base.has(key))
  const list = holdsAccess(member) ? carries : []
  return {
    role,
    list,
    carries,
    added: grants.filter((key) => !ROLE_BUNDLES[role].includes(key)),
    removed: restrictions.filter((key) => ROLE_BUNDLES[role].includes(key)),
    has: (key) => list.includes(key),
  }
}

const listed = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [])

/**
 * The single answer every layer asks: may this actor do this thing?
 *
 * Accepts a role string, a member row or an already-resolved permission set, so
 * the service, the hook and the page can call it with whatever they hold.
 */
export function can(actor, permission) {
  if (!permission) return false
  if (Array.isArray(actor)) return actor.includes(permission) || ALWAYS_GRANTED.includes(permission)
  if (typeof actor === 'string') return rolePermissions(actor).includes(permission)
  if (actor && typeof actor === 'object') return effectivePermissions(actor).has(permission)
  return false
}

// ---- Guards: who may change whom ----------------------------------------

/** A refusal is a decision with a reason attached, never a silent no. */
const deny = (reason) => ({ ok: false, reason })
const allow = () => ({ ok: true, reason: null })

/**
 * May this actor hold a member at `nextRole`?
 *
 * Three rules, each of which the migration's `guard_membership_change()` raises on too, so a
 * picker cannot offer what the database would refuse: an Owner row is the workspace itself, so
 * only an Owner may hand it over; only an Owner may make anybody an Administrator, because an
 * Administrator who could appoint Administrators is an Owner with extra steps and no way of
 * being stepped down; and a role without `team.manage` moves nobody at all.
 */
export function canAssignRole(actor, nextRole) {
  if (!isRole(nextRole)) return deny('That role does not exist.')
  const actorRole = isRole(actor?.role ?? actor) ? (actor.role ?? actor) : 'staff'
  if (actorRole === 'owner') return allow()
  if (!can(actor, 'team.manage')) return deny('Your role does not include assigning roles.')
  if (nextRole === 'owner') return deny('Only the Owner can hand over the Owner role.')
  if (nextRole === 'administrator') {
    return deny('Only the Owner can make somebody an Administrator, an Administrator neither appoints nor changes another.')
  }
  return allow()
}

/** Is `target` someone this actor may touch at all? */
export function canTouchMember(actor, target) {
  if (!target) return deny('That member is not in this workspace.')
  if (target.isSelf) return deny('This is your own account.')
  // Asked before the reach rules because it is the more basic answer: a row that is still an
  // offer has no role to move, no overrides to set and no access to stop. The register keeps it
  // so the address is not forgotten, and the way to change your mind is to cancel and re-send.
  if (isOffer(target)) {
    return deny(
      'An invitation is not a member yet, so there is nothing here to change, cancel the offer and send it again with the role you want.',
    )
  }
  // Asked before the rank rules so a Manager or a Staff member is told the real
  // reason — they have no team reach at all — rather than being told who does.
  if (!can(actor, 'team.manage')) return deny('Your role does not include changing team members.')
  const actorRole = isRole(actor?.role ?? actor) ? (actor.role ?? actor) : 'staff'
  if (target.role === 'owner') {
    return actorRole === 'owner'
      ? allow()
      : deny('The Owner row belongs to the workspace itself, only an Owner may change it.')
  }
  if (target.role === 'administrator' && actorRole !== 'owner') {
    return deny('Only the Owner may change an Administrator.')
  }
  return allow()
}

/** May this actor remove `target` from the workspace? */
export function canRemoveMember(actor, target, members = []) {
  if (!target) return deny('That member is not in this workspace.')
  // Before the general touch rule, so the refusal says what was attempted: removing
  // yourself is a different mistake from editing somebody out of reach.
  if (target.isSelf) return deny('You cannot remove your own account from the workspace.')
  const touched = canTouchMember(actor, target)
  if (!touched.ok) return touched
  if (!can(actor, 'team.remove')) return deny('Your role does not include removing members.')
  if (target.role === 'owner') return deny('Remove the Owner role from somebody else before removing this account.')
  const owners = members.filter((member) => member.role === 'owner' && member.status !== 'removed')
  if (owners.length === 1 && owners[0]?.id === target?.id) return deny('A workspace must keep an Owner.')
  return allow()
}

/** May this actor change an individual member's permission overrides? */
export function canEditPermissions(actor, target) {
  const touched = canTouchMember(actor, target)
  if (!touched.ok) return touched
  if (!can(actor, 'team.manage')) return deny('Your role does not include changing permissions.')
  if (isRole(target?.role) && roleRank(target.role) < roleRank(effectiveActorRole(actor))) {
    return deny('A member cannot be edited into a position above the person editing them.')
  }
  return allow()
}

const effectiveActorRole = (actor) => (isRole(actor?.role ?? actor) ? actor.role ?? actor : 'staff')

// ---- Members, status and invitations -------------------------------------

export const MEMBER_STATUSES = {
  active: { value: 'active', label: 'Active', tone: 'success', blurb: 'Signed in at least once, or linked to an account.' },
  invited: { value: 'invited', label: 'Invited', tone: 'info', blurb: 'Awaiting the invitation. Holds no access yet.' },
  suspended: { value: 'suspended', label: 'Suspended', tone: 'danger', blurb: 'Access stopped; the record and their history stay.' },
  expired: { value: 'expired', label: 'Invitation expired', tone: 'warning', blurb: 'The link aged out before it was used.' },
  revoked: { value: 'revoked', label: 'Invitation revoked', tone: 'neutral', blurb: 'The offer was cancelled before it was used.' },
}

/**
 * The statuses that describe an *offer* rather than a seat.
 *
 * A membership row is created the moment an address is invited and it survives the answer or
 * the cancelling of that offer, so the split between "belongs here" and "was written to" cannot
 * be made on the row's existence — it is made on the status. Everything that counts people
 * (the roster tile, the role split, the roster table) asks this question, so an invitation can
 * never be listed as a member or credited with the capabilities its offered role carries.
 */
export const OFFER_STATUSES = ['invited', 'expired', 'revoked']

export function isOffer(member) {
  return OFFER_STATUSES.includes(member?.status)
}

/** How long an invitation stays usable. Chosen so it survives a weekend, not a quarter. */
export const INVITE_TTL_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000

export function inviteExpiresAt(sentAt, days = INVITE_TTL_DAYS) {
  const at = parseDate(sentAt, new Date())
  return at ? new Date(at.getTime() + days * DAY_MS) : null
}

/**
 * The state an invitation is *actually* in, derived on every read.
 *
 * A stored row says `invited`; only the clock says whether that offer is still
 * open. Reading it here rather than saving it means an expired invite cannot
 * linger as "pending" because nobody ran a sweep job.
 */
export function invitationState(member, now = new Date()) {
  if (!member || member.status !== 'invited') return null
  const expiresAt = member.expiresAt ? parseDate(member.expiresAt, now) : inviteExpiresAt(member.invitedAt ?? member.addedAt, now)
  if (!expiresAt) {
    return { status: 'invited', label: 'Invited', tone: 'info', expired: false, daysLeft: null, reason: null }
  }
  const msLeft = expiresAt.getTime() - startOf(now).getTime()
  if (msLeft < 0) {
    return {
      status: 'expired',
      label: 'Invitation expired',
      tone: 'warning',
      expired: true,
      daysLeft: 0,
      reason: `The link aged out ${Math.ceil(Math.abs(msLeft) / DAY_MS)} day(s) after ${formatShort(expiresAt)}.`,
    }
  }
  const daysLeft = Math.max(1, Math.ceil(msLeft / DAY_MS))
  return {
    status: 'invited',
    label: daysLeft <= 2 ? `Expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}` : 'Awaiting acceptance',
    tone: daysLeft <= 2 ? 'warning' : 'info',
    expired: false,
    daysLeft,
    reason: `Valid until ${formatShort(expiresAt)}.`,
  }
}

const startOf = (value) => {
  const date = new Date(value)
  date.setHours(0, 0, 0, 0)
  return date
}
const formatShort = (value) =>
  new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' }).format(value)

/** Is this member row backed by a real account, or only an offer so far? */
export function isLinked(member) {
  return Boolean(member?.userId)
}

/**
 * Occupancy of the workspace: derived, never typed in.
 *
 * `seats` and `byRole` count only rows that hold a seat — an offer is an address the workspace
 * has written to and not yet a person who belongs here, so the roster tile cannot count a
 * cancelled or unanswered invitation as a member. That keeps the tile and the Roster tab, which
 * is split by the same `isOffer()`, showing the same figure. The derived state of an offer does
 * not decide anything: the stored status does, so an aged-out invitation cannot be promoted into
 * `seats` by the clock.
 */
export function summarizeTeam(members, now = new Date()) {
  const rows = members ?? []
  const counts = { total: 0, seats: 0, active: 0, invited: 0, suspended: 0, expired: 0, owners: 0 }
  const byRole = ROLE_VALUES.reduce((acc, role) => ({ ...acc, [role]: 0 }), {})
  let lastSeen = null

  rows.forEach((member) => {
    counts.total += 1
    const state = invitationState(member, now)
    const status = state?.expired ? 'expired' : member.status
    if (counts[status] != null) counts[status] += 1
    if (!isOffer(member)) {
      counts.seats += 1
      if (isRole(member.role)) byRole[member.role] += 1
    }
    if (member.role === 'owner') counts.owners += 1
    const at = parseDate(member.lastActive, now)
    if (at && (!lastSeen || at.getTime() > lastSeen.getTime())) lastSeen = at
  })

  return { ...counts, byRole, lastSeen }
}

/** Owner first, then by name — the order the roster and the matrix both use. */
export function sortMembers(members) {
  return [...(members ?? [])].sort(
    (a, b) => roleRank(a.role) - roleRank(b.role) || String(a.name).localeCompare(String(b.name)),
  )
}

/** Options for a role picker: everything except what only an Owner may give. */
export function assignableRoles(actor) {
  return ROLE_LIST.filter((role) => canAssignRole(actor, role.value).ok)
}

/**
 * All four roles, each carrying the reason this actor may or may not put it on
 * somebody — including the one reason `canAssignRole` cannot see on its own, that
 * a second Owner row would leave the workspace unsupervisable.
 *
 * The picker shows every tile and refuses in words, because a role the interface
 * quietly deleted is a rule nobody learns. `ownersElsewhere` is counted by the
 * caller from the rows it holds, so the same helper answers for an invitation
 * (nobody is being changed) and for a role move (the target may be the Owner).
 */
export function roleChoices(actor, { ownersElsewhere = 0 } = {}) {
  return ROLE_LIST.map((role) => {
    const grant = canAssignRole(actor, role.value)
    if (!grant.ok) return { ...role, refusal: grant.reason }
    if (role.value === 'owner' && ownersElsewhere > 0) {
      return {
        ...role,
        refusal: 'This workspace already has an Owner on another row. Only one may hold it, so hand the role over instead of adding a second.',
      }
    }
    return { ...role, refusal: null }
  })
}

/**
 * Is this workspace without an Owner already?
 * Asked by both the client and the migration's trigger, because "one Owner" is the
 * rule that decides who can be told to do anything at all.
 */
export function ownersOn(members) {
  return (members ?? []).filter((member) => member.role === 'owner' && !['revoked', 'removed'].includes(member.status))
}

// ---- Invitations as records ---------------------------------------------

export const INVITE_RESENT_AFTER_DAYS = 3

/** Whether a pending invite may be sent again, and what to say if it may not. */
export function resendWindow(member, now = new Date()) {
  const state = invitationState(member, now)
  if (!state) {
    if (member?.status === 'revoked') {
      return deny('That invitation was cancelled. Send a fresh one to the address instead.')
    }
    if (member?.status === 'expired') {
      return deny('The invitation has expired. Send a new one instead.')
    }
    return deny('This person is already a member of the workspace.')
  }
  if (state.expired) return deny('The invitation has expired. Send a new one instead.')
  const at = parseDate(member.invitedAt ?? member.addedAt, now)
  if (!at) return allow()
  const sinceDays = Math.floor((startOf(now).getTime() - startOf(at).getTime()) / DAY_MS)
  if (sinceDays < INVITE_RESENT_AFTER_DAYS) {
    return deny(`An invitation went out ${sinceDays === 0 ? 'today' : `${sinceDays} day(s) ago`}. It is still valid.`)
  }
  return allow()
}

/** What an email address says when there is no email delivery yet. */
export function invitationMessage(member) {
  const state = invitationState(member, new Date())
  if (!state) return `${member?.name ?? 'This member'} is part of the workspace.`
  if (state.expired) return `The invitation for ${member?.email} ${state.reason}`
  return `Invitation recorded for ${member?.email} as ${roleLabel(member?.role)}, ${state.reason}`
}

// ---- Copy ---------------------------------------------------------------

/** A sentence that says what a role change actually did to somebody's reach. */
export function describeRoleChange(before, after) {
  const from = rolePermissions(before)
  const to = rolePermissions(after)
  const gained = to.filter((key) => !from.includes(key)).map(permissionLabel)
  const lost = from.filter((key) => !to.includes(key)).map(permissionLabel)
  const bits = []
  if (gained.length) {
    // A promotion from nothing is better said as what the role covers than as a list
    // of all seventeen capabilities.
    if (from.length === 0) bits.push(`they can now reach everything ${roleLabel(after)} covers`)
    else bits.push(`gains ${list(gained)}`)
  }
  if (lost.length) bits.push(`loses ${list(lost)}`)
  if (!bits.length) return `${roleLabel(after)} carries the same capabilities as ${roleLabel(before)}.`
  return `Moving from ${roleLabel(before)} to ${roleLabel(after)} ${list(bits)}.`
}

const list = (items) =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`

/** How a permission override reads in the roster, without a count nobody asked for. */
export function overrideSummary(member) {
  const { added, removed } = effectivePermissions(member)
  if (!added.length && !removed.length) return null
  const bits = []
  if (added.length) bits.push(`+${added.length} granted`)
  if (removed.length) bits.push(`−${removed.length} withheld`)
  return bits.join(' · ')
}

/**
 * The sentence for a capability this session's row does not hold.
 *
 * A page needs one of these whenever it keeps a control visible and locked — which is
 * every control in this module, since hiding an action teaches nobody that the workspace
 * is role-governed. The roles named here are read out of `ROLE_BUNDLES`, so the line
 * cannot promise that "an Administrator can do it instead" after a bundle changes.
 */
export function missingCapability(permission) {
  const label = permissionLabel(permission)
  const holders = ROLE_LIST.filter((role) => rolePermissions(role.value).includes(permission))
  if (!holders.length) {
    return `“${label}” is carried by none of the four roles, so it can only arrive as a permission granted to one member.`
  }
  const names = holders.map((role) => role.label).join(' and ')
  return `Your row does not hold “${label}”, which ${holders.length === 1 ? `only ${names} carries` : `only ${names} carry`}.`
}

/** The honest ceiling of this module, shown on the page rather than hidden. */
export function teamLimits({ actor, supabaseConfigured, members, failures }) {
  const limits = []
  if (!supabaseConfigured) {
    limits.push(
      'Demo mode: this roster is held in this browser, and the checks that guard it are the ones in teamService. The policies in supabase/migrations enforce the same rules inside PostgreSQL once a project is connected, until then no database is refusing anything on your behalf.',
    )
  }
  if (!actor) {
    limits.push(
      'No membership row on this session answers for you, so nothing here can tell what you are allowed to do. Every control stays locked until one exists.',
    )
  }
  const owners = ownersOn(members ?? [])
  if (owners.length === 0) {
    limits.push('No Owner is on the roster. Somebody has to hold it before Administrator rows can be changed.')
  } else if (owners.every((row) => isOffer(row))) {
    limits.push(
      'The only row carrying Owner is an invitation nobody has answered yet, so there is still nobody who can change an Administrator row until it is accepted.',
    )
  }
  if (failures?.length) {
    limits.push(`The last save did not reach the server: ${failures[0]}.`)
  }
  return limits
}
