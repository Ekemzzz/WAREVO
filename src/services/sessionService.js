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

/** Thrown when a write is attempted with no business context to file it under. */
export class NoBusinessError extends Error {
  constructor(message = 'No business is attached to this session') {
    super(message)
    this.name = 'NoBusinessError'
  }
}

// ---- The auth seam -------------------------------------------------------

/**
 * When a Supabase project is connected, the auth session — not the demo object — says
 * who is asking. `teamService` matches a membership row on this address and the
 * migration answers the same question with `auth.jwt() ->> 'email'`, so the client and
 * PostgreSQL decide from one identity rather than two.
 *
 * Nothing is authorized from here. The row level security policy is the authority; this
 * only decides which roster row the interface highlights as "you", which is exactly the
 * thing a fake `currentUser.role` in display data must never be trusted to decide.
 */
let authIdentity = null

function readIdentity(session) {
  const user = session?.user
  if (!user?.id) return null
  const email = String(user.email ?? '').trim().toLowerCase()
  return { userId: String(user.id), email: email || null }
}

if (isSupabaseConfigured && supabase) {
  try {
    supabase.auth
      .getSession()
      .then(({ data }) => {
        authIdentity = readIdentity(data?.session)
      })
      .catch((error) => {
        if (import.meta.env.DEV) console.warn('[WAREVO] the auth session could not be read', error)
      })
    supabase.auth.onAuthStateChange((_event, session) => {
      authIdentity = readIdentity(session)
    })
  } catch (error) {
    if (import.meta.env.DEV) console.warn('[WAREVO] the auth listener could not be attached', error)
  }
}

/** The signed-in auth user's id and address, or null while running in demo mode. */
export function getAuthIdentity() {
  return authIdentity
}

/** The signed-in user, for display only — never for authorization decisions. */
export function getCurrentUser() {
  const account = getWorkspaceSettings()?.account
  const auth = getAuthIdentity()
  if (!account && !auth) return currentUser
  // Only the display fields an account may carry; identity and tenant stay the
  // session's, so a saved name cannot become a way of claiming another business.
  return {
    ...currentUser,
    name: account?.name || currentUser.name,
    initials: account?.initials || currentUser.initials,
    // An auth address outranks a typed one: it is the only address the database agrees
    // to have verified. In demo mode there is none, so the stored account answers.
    email: auth?.email ?? account?.email ?? null,
    phone: account?.phone ?? null,
    title: account?.title ?? null,
  }
}

// ---- The settings seam ---------------------------------------------------

/**
 * `settingsService` publishes its stored workspace profile in here at module
 * load, as a getter rather than a snapshot, so a currency or a time zone saved
 * on the Settings page is answered by every service on its next read.
 *
 * The direction is deliberate: settings imports session, never the other way.
 * Session stays the leaf that only answers *who*, and knows nothing about how a
 * profile is stored or validated — the same shape as `registerCategorySource`.
 */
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
  return currentUser?.business ?? null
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
