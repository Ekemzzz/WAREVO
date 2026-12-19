// ---------------------------------------------------------------------------
// Session / tenant identity.
//
// "Each category must belong to the authenticated business" needs one place to
// answer *whose* data this is. Today that answer is the demo user; the auth step
// replaces the body of getCurrentBusiness() with the Supabase session claim and
// every service that scopes by businessId keeps working untouched.
//
// Keep this module free of React and of any other service.
// ---------------------------------------------------------------------------

import { currentUser } from '@/data/mockData'
import { CURRENCY_CODE, LOCALE } from '@/config/constants'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { registerWorkspaceFormat } from '@/utils/format'
import { createEmitter } from '@/utils/emitter'

/** Thrown when a write is attempted with no business context to file it under. */
export class NoBusinessError extends Error {
  constructor(message = 'No business is attached to this session') {
    super(message)
    this.name = 'NoBusinessError'
  }
}

// ---- The auth seam -------------------------------------------------------
let snapshot = {
  status: isSupabaseConfigured ? 'anonymous' : 'demo',
  identity: null,
  business: null,
  membership: null,
  capabilities: [],
  error: null,
}

const sessionChanged = createEmitter({ label: 'session listener' })

function publish(patch) {
  snapshot = { ...snapshot, ...patch }
  sessionChanged.emit(snapshot)
  return snapshot
}

function readIdentity(session) {
  const user = session?.user
  if (!user?.id) return null
  const email = String(user.email ?? '').trim().toLowerCase()
  return { userId: String(user.id), email: email || null }
}

async function resolveTenant() {
  if (!isSupabaseConfigured || !supabase) {
    return publish({ status: 'demo', identity: null, business: null, membership: null, capabilities: [], error: null })
  }
  const identity = snapshot.identity
  if (!identity?.userId) {
    return publish({ status: 'anonymous', business: null, membership: null, capabilities: [], error: null })
  }

  publish({ status: 'resolving', business: null, membership: null, capabilities: [], error: null })

  const { data, error } = await supabase
    .from('business_members')
    .select(
      'id, business_id, email, full_name, role, status, grants, restrictions, created_at,' +
        ' businesses ( id, name, plan, currency, locale, time_zone, date_format, logo )',
    )
    .eq('user_id', identity.userId)
    .order('created_at', { ascending: true })

  if (error) {
    return publish({ status: 'refused', error: error.message })
  }

  // A linked row is preferred, and among linked rows an active one. An address holding
  // both a revoked invitation and a live membership must not be read as the revoked one.
  const rows = data ?? []
  const row = rows.find((r) => r.status === 'active') ?? rows[0] ?? null

  if (!row) {
    return publish({
      status: 'refused',
      error: 'No workspace has added this address to its roster yet.',
    })
  }
  if (row.status !== 'active') {
    return publish({
      status: 'refused',
      membership: shapeMembership(row),
      error: `This membership is ${row.status}, not active.`,
    })
  }

  const { data: granted, error: permsError } = await supabase.rpc('member_permissions', {
    p_business: row.business_id,
  })

  return publish({
    status: 'active',
    business: shapeBusiness(row),
    membership: shapeMembership(row),
    capabilities: permsError ? [] : granted ?? [],
    error: permsError?.message ?? null,
  })
}

const shapeBusiness = (row) =>
  row.businesses
    ? {
        id: row.businesses.id ?? row.business_id,
        name: row.businesses.name ?? null,
        plan: row.businesses.plan ?? null,
        currency: row.businesses.currency ?? null,
        locale: row.businesses.locale ?? null,
        timeZone: row.businesses.time_zone ?? null,
        dateFormat: row.businesses.date_format ?? 'll',
        logo: row.businesses.logo ?? null,
      }
    : { id: row.business_id, name: row.business_id, plan: null, currency: null, locale: null, timeZone: null, dateFormat: 'll', logo: null }

const shapeMembership = (row) => ({
  id: row.id,
  businessId: row.business_id,
  email: row.email,
  fullName: row.full_name,
  role: row.role,
  status: row.status,
  grants: row.grants ?? [],
  restrictions: row.restrictions ?? [],
})

if (isSupabaseConfigured && supabase) {
  try {
    supabase.auth
      .getSession()
      .then(({ data }) => {
        publish({ identity: readIdentity(data?.session) })
        return resolveTenant()
      })
      .catch((error) => {
        if (import.meta.env.DEV) console.warn('[WAREVO] the auth session could not be read', error)
        publish({ status: 'refused', error: error?.message ?? String(error) })
      })
    supabase.auth.onAuthStateChange((_event, session) => {
      publish({ identity: readIdentity(session) })
      resolveTenant()
    })
  } catch (error) {
    if (import.meta.env.DEV) console.warn('[WAREVO] the auth listener could not be attached', error)
  }
}

/** The signed-in auth user's id and address, or null while running in demo mode. */
export function getAuthIdentity() {
  return snapshot.identity
}

/** Everything the session currently knows, as one immutable read. */
export function getSessionSnapshot() {
  return snapshot
}

/** The session changed — signed in, out, or the tenant read landed. */
export function onSessionChange(handler) {
  return sessionChanged.subscribe(handler)
}

/** True while no project is attached, which is the only state mockData answers for. */
export function isDemoMode() {
  return snapshot.status === 'demo'
}

/** The live `business_members` row, or null in demo mode and before one is read. */
export function getSessionMembership() {
  return snapshot.membership
}

/** `member_permissions()`'s own answer for this session. */
export function getSessionCapabilities() {
  return snapshot.capabilities
}

// ---- Commands ------------------------------------------------------------

/** GoTrue is deliberately vague here; the roster is not, so neither is this. */
function explainFailure(error) {
  const code = String(error?.code ?? '')
  const message = String(error?.message ?? '').toLowerCase()
  if (code === 'email_not_confirmed' || message.includes('not confirmed')) {
    return 'This address has not confirmed its invitation yet.'
  }
  if (message.includes('rate') || message.includes('too many')) {
    return 'Too many attempts. Wait a minute before trying again.'
  }
  if (code === 'invalid_credentials' || message.includes('invalid login')) {
    return 'That address and password do not match an account.'
  }
  return error?.message || 'Sign-in failed.'
}

/**
 * Password sign-in. Returns `{ ok }` rather than throwing, because the caller is a form
 * that has to render the reason either way.
 */
export async function signIn(email, password) {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, message: 'This build has no Supabase project attached, so there is nothing to sign in to.' }
  }
  const address = String(email ?? '').trim().toLowerCase()
  if (!address || !password) return { ok: false, message: 'Both an address and a password are needed.' }

  const { error } = await supabase.auth.signInWithPassword({ email: address, password })
  if (error) return { ok: false, message: explainFailure(error) }
  return { ok: true }
}

export async function signOut() {
  if (!isSupabaseConfigured || !supabase) return { ok: true, demo: true }
  const { error } = await supabase.auth.signOut()
  publish({ status: 'anonymous', identity: null, business: null, membership: null, capabilities: [], error: null })
  return error ? { ok: false, message: explainFailure(error) } : { ok: true }
}

/** The signed-in user, for display only — never for authorization decisions. */
export function getCurrentUser() {
  const account = getWorkspaceSettings()?.account
  const auth = getAuthIdentity()
  const member = snapshot.membership
  if (!account && !auth && !member) return currentUser
  // Only the display fields an account may carry; identity and tenant stay the
  // session's, so a saved name cannot become a way of claiming another business.
  const name = member?.fullName || account?.name || currentUser.name
  return {
    ...currentUser,
    name,
    initials: initialsOf(name, account?.initials),
    // An auth address outranks a typed one: it is the only address the database agrees
    // to have verified. In demo mode there is none, so the stored account answers.
    email: auth?.email ?? member?.email ?? account?.email ?? null,
    phone: account?.phone ?? null,
    title: account?.title ?? null,
  }
}

/** Two letters for the avatar. A chosen mark wins; otherwise the name supplies it. */
function initialsOf(name, stored) {
  if (stored) return stored
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  return (parts[0][0] + (parts[1]?.[0] ?? '')).toUpperCase()
}

let workspaceSettings = null

export function registerWorkspaceSettings(getter) {
  workspaceSettings = typeof getter === 'function' ? getter : null
}

/** The stored profile, or null when the settings module has not answered yet. */
export function getWorkspaceSettings() {
  try {
    return workspaceSettings?.() ?? null
  } catch (error) {
    if (import.meta.env.DEV) console.warn('[WAREVO] the workspace settings seam failed', error)
    return null
  }
}

/**
 * The business every record is scoped to. Returns `null` when nobody is
 * signed in to an organisation, which the services turn into a clear error
 * instead of writing an orphan row.
 */
export function getCurrentBusiness() {
  // Demo mode is the only state where mockData still names a tenant. Once a project is
  // attached the roster decides, and a session with no active row has no business — even
  // when the roster row exists but reads `invited` or `suspended`.
  if (!isSupabaseConfigured) return currentUser?.business ?? null
  return snapshot.status === 'active' ? snapshot.business : null
}

export function getBusinessId() {
  return getCurrentBusiness()?.id ?? null
}

/**
 * Guard for writes: a record must be filed under a business, so creating one
 * without a session is rejected rather than silently accepted. Categories and
 * stock movements both run every write through this.
 */
export function requireBusiness() {
  const business = getCurrentBusiness()
  if (!business?.id) {
    throw new NoBusinessError('Sign in to a business before saving records.')
  }
  return business
}

/** True when `row` belongs to the current business. Rows without an owner never do. */
export function belongsToCurrentBusiness(row) {
  const id = getBusinessId()
  return Boolean(id) && row?.businessId === id
}

/**
 * How the business wants its figures presented: name, currency, locale, zone.
 *
 * Money on a report has to be in the tenant's currency, and the only honest
 * answer when the tenant record carries none is that the system default is being
 * used *and said to be*. `currencySource` is part of the answer rather than an
 * internal detail, because a report that quietly assumes USD is a report nobody
 * can sign off on. Since the settings step, `business.currency` is a value a
 * person chose on the Settings page and stored in the workspace profile, so the
 * source normally reads *business* — and every figure in the app follows without
 * another change, because this is the only place money's presentation is decided.
 */
export function getBusinessProfile() {
  const business = getCurrentBusiness()
  const stored = getWorkspaceSettings() ?? {}
  const currency = stored.currency ?? business?.currency ?? null
  const locale = stored.locale ?? business?.locale ?? null
  return {
    name: stored.name ?? business?.name ?? null,
    plan: business?.plan ?? null,
    currency: currency ?? CURRENCY_CODE,
    locale: locale ?? LOCALE,
    timeZone: stored.timeZone ?? null,
    timeZoneSource: stored.timeZone ? 'business' : 'not chosen',
    dateFormat: stored.dateFormat ?? 'll',
    logo: stored.logo ?? null,
    currencySource: currency ? 'business' : 'system default',
    localeSource: locale ? 'business' : 'system default',
  }
}

/**
 * Hands the answer to the formatters.
 *
 * `utils/format.js` cannot import a service, so the registration runs this way: the
 * modules that print money and dates ask `formatCurrency`/`formatDate` with no
 * currency at all, and those fall back to whatever this session's workspace chose.
 * A getter, not a snapshot, so a currency saved on the Settings page is the currency
 * the next read prints — with no page, hook or component carrying the value itself.
 */
registerWorkspaceFormat(() => {
  const profile = getBusinessProfile()
  return {
    currency: profile.currency,
    locale: profile.locale,
    timeZone: profile.timeZone,
    dateFormat: profile.dateFormat,
  }
})
