// ---------------------------------------------------------------------------
// Workspace settings — the profile, the regional format, the logo, the account.
//
// This is the module that decides how money and dates look everywhere else, and
// it does it by *publishing a seam* rather than by being asked. `sessionService`
// is the only place that answers "whose data is this", and it knows nothing about
// storage; at load this module hands it a getter, so `getBusinessProfile()` starts
// returning a currency a person chose and every report, invoice and ledger figure
// follows on its next read. No formatter takes a currency argument, no page keeps
// its own copy: one row, one answer.
//
// The same getter feeds the notification feed its routing, which is what makes the
// preferences on this screen real rather than decorative — a type switched off here
// stops reaching the inbox, and the notification centre says so instead of claiming
// a setting nothing reads.
//
// Writes are gated on the actor's membership (`settings.manage`), and the answer is
// not merely a disabled button: `teamService` refuses the call and the migration's
// policies refuse the row. In demo mode there is no Postgres behind that second
// layer, and `limits` says so out loud rather than implying enforcement that is not
// there.
// ---------------------------------------------------------------------------

import { businessProfile as seedProfile, accountProfile as seedAccount } from '@/data/mockData'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { PermissionError, canNow, getActor } from '@/services/teamService'
import {
  getAuthIdentity,
  getBusinessId,
  getCurrentUser,
  registerWorkspaceSettings,
} from '@/services/sessionService'
import { createEmitter } from '@/utils/emitter'
import {
  ACCOUNT_FIELDS,
  defaultNotificationPreferences,
  guessTimeZone,
  isInAppEnabled,
  isLogoSrc,
  logoBytes,
  logoProblem,
  movedAccountFields,
  mutedPreferenceLabels,
  settingsLimits,
  timeZoneFacts,
  validateAccount,
  validateProfile,
  withPreferenceDefaults,
} from '@/utils/settings'
import { formatDate as formatStamp } from '@/utils/format'

const TABLE = 'businesses'
const STORAGE_PREFIX = 'warevo:settings:v1'
const CHANGE_LOG_LIMIT = 40

const READ_LATENCY_MS = 400
const WRITE_LATENCY_MS = 360

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const trimmed = (value) => {
  const given = String(value ?? '').trim()
  return given ? given : null
}

// ---- Live record ---------------------------------------------------------

let record = null
let loadedFor = null
let syncFailure = null

function blank() {
  const id = getBusinessId()
  return {
    businessId: id,
    profile: {
      name: seedProfile.name,
      legalId: seedProfile.legalId ?? null,
      industry: seedProfile.industry ?? null,
      email: seedProfile.email ?? null,
      phone: seedProfile.phone ?? null,
      website: seedProfile.website ?? null,
      address: seedProfile.address ?? null,
      plan: seedProfile.plan ?? null,
    },
    // Empty means *not chosen yet*. The app then reads its system default and
    // says so, which is the difference between a preference and an assumption.
    currency: seedProfile.currency ?? null,
    locale: null,
    timeZone: seedProfile.timeZone ?? null,
    dateFormat: seedProfile.dateFormat ?? 'll',
    logo: isLogoSrc(seedProfile.logo) ? seedProfile.logo : null,
    preferences: defaultNotificationPreferences(),
    account: {
      name: seedAccount.name,
      email: seedAccount.email ?? null,
      phone: seedAccount.phone ?? null,
      title: seedAccount.title ?? null,
    },
    changes: [],
    savedAt: null,
  }
}

function ensureLoaded() {
  const id = getBusinessId()
  if (!id) {
    record = null
    loadedFor = null
    return false
  }
  if (loadedFor === id && record) return true
  loadedFor = id
  syncFailure = null
  record = isSupabaseConfigured ? blank() : { ...blank(), ...readStorage(id) }
  record.preferences = withPreferenceDefaults(record.preferences)
  return true
}

/** The stored row, normalised for the forms. Never throws, never invents. */
function snapshot() {
  if (!ensureLoaded()) return null
  const browserZone = guessTimeZone()
  const zone = record.timeZone || browserZone
  const facts = timeZoneFacts(zone)
  const effectiveCurrency = record.currency ?? 'USD'
  const effectiveLocale = record.locale ?? 'en-US'
  const muted = mutedPreferenceLabels(record.preferences)

  return {
    businessId: record.businessId,
    profile: { ...record.profile },
    regional: {
      currency: effectiveCurrency,
      currencyChosen: Boolean(record.currency),
      currencySource: record.currency ? 'business' : 'system default',
      locale: effectiveLocale,
      localeChosen: Boolean(record.locale),
      timeZone: record.timeZone ?? null,
      timeZoneChosen: Boolean(record.timeZone),
      effectiveZone: facts,
      browserZone,
      sameZone: !record.timeZone || record.timeZone === browserZone,
      dateFormat: record.dateFormat ?? 'll',
    },
    logo: {
      src: isLogoSrc(record.logo) ? record.logo : null,
      bytes: logoBytes(record.logo),
      set: Boolean(isLogoSrc(record.logo)),
    },
    account: {
      ...record.account,
      initials: initialsOf(record.account.name),
      // The address the auth provider actually vouches for, when there is one.
      authEmail: getAuthIdentity()?.email ?? null,
      heldIn: isSupabaseConfigured ? 'the auth user' : 'this browser',
    },
    preferences: { ...record.preferences },
    muted,
    changes: [...record.changes],
    savedAt: record.savedAt,
    persistedIn: isSupabaseConfigured ? 'PostgreSQL' : 'this browser',
    source: isSupabaseConfigured ? 'supabase' : 'demo',
    syncFailure,
  }
}

function initialsOf(name) {
  return String(name ?? '')
    .split(' ')
    .filter((word) => /^[A-Za-z0-9]/.test(word))
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
}

// ---- The seam other modules read ----------------------------------------

/**
 * The shape `sessionService.getBusinessProfile()` and the notification feed work
 * from. A getter, not a snapshot: a currency changed on this screen has to be the
 * currency the next report prints.
 */
export function getSettings() {
  if (!ensureLoaded()) return null
  return {
    name: record.profile.name,
    currency: record.currency,
    locale: record.locale,
    timeZone: record.timeZone,
    dateFormat: record.dateFormat,
    // Sanitised on the way out, because every document builder reads this field and hands
    // it to an <img>: a value from an old row that is not an image is worth nothing to them.
    logo: isLogoSrc(record.logo) ? record.logo : null,
    account: record.account,
  }
}

/** The routing table the notification feed filters itself by, type by type. */
export function getNotificationPreferences() {
  if (!ensureLoaded()) return defaultNotificationPreferences()
  return record.preferences
}

export function deliversType(type) {
  return isInAppEnabled(getNotificationPreferences(), type)
}

const changed = createEmitter({ label: 'settings listener' })

/** Tells listeners a stored value moved, so a hook can re-read rather than guess. */
export function onSettingsChange(handler) {
  return changed.subscribe(handler)
}

registerWorkspaceSettings(getSettings)

// ---- Persistence: PostgreSQL --------------------------------------------

function toDb(row) {
  return {
    id: row.businessId,
    name: row.profile.name,
    legal_id: row.profile.legalId,
    industry: row.profile.industry,
    email: row.profile.email,
    phone: row.profile.phone,
    website: row.profile.website,
    address: row.profile.address,
    plan: row.profile.plan,
    currency: row.currency,
    locale: row.locale,
    time_zone: row.timeZone,
    date_format: row.dateFormat,
    logo: row.logo,
    notification_prefs: row.preferences,
    updated_at: row.savedAt,
  }
}

function fromDb(data) {
  if (!data) return null
  return {
    businessId: data.id,
    profile: {
      name: data.name ?? seedProfile.name,
      legalId: trimmed(data.legal_id),
      industry: trimmed(data.industry),
      email: trimmed(data.email),
      phone: trimmed(data.phone),
      website: trimmed(data.website),
      address: trimmed(data.address),
      plan: trimmed(data.plan) ?? seedProfile.plan ?? null,
    },
    currency: trimmed(data.currency),
    locale: trimmed(data.locale),
    timeZone: trimmed(data.time_zone),
    dateFormat: trimmed(data.date_format) ?? 'll',
    logo: isLogoSrc(data.logo) ? data.logo : null,
    preferences: withPreferenceDefaults(data.notification_prefs),
    account: { ...blank().account },
    changes: [],
    savedAt: data.updated_at ?? null,
  }
}

function pushToDb() {
  if (!isSupabaseConfigured || !supabase || !record) return
  supabase
    .from(TABLE)
    .upsert(toDb(record), { onConflict: 'id' })
    .then(({ error }) => {
      if (error) syncFailure = error.message
    })
}

async function loadFromDb() {
  const id = getBusinessId()
  if (!id || !supabase) return
  const { data, error } = await supabase.from(TABLE).select('*').eq('id', id).maybeSingle()
  if (error) {
    syncFailure = error.message
    return
  }
  const remote = fromDb(data)
  if (!remote) return
  // The server row wins, but the account half is this person's own record and
  // lives on the auth user, so it is never overwritten by a workspace read.
  const account = record?.account
  record = { ...remote, account: account ?? remote.account }
  syncFailure = null
}

// ---- Persistence: demo register -----------------------------------------

function storageKeyFor(id) {
  return `${STORAGE_PREFIX}:${id}`
}

function readStorage(id) {
  try {
    const raw = window.localStorage.getItem(storageKeyFor(id))
    const parsed = raw ? JSON.parse(raw) : null
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch (error) {
    if (import.meta.env.DEV) console.warn('[WAREVO] stored settings could not be read', error)
    return {}
  }
}

function writeStorage() {
  if (isSupabaseConfigured || !record) return
  try {
    window.localStorage.setItem(storageKeyFor(record.businessId), JSON.stringify(record))
  } catch (error) {
    // A quota failure is worth saying: the most likely cause is a logo too big
    // for this browser, and a silent catch would leave the page claiming a save.
    syncFailure = 'This browser refused to store the change.'
    if (import.meta.env.DEV) console.warn('[WAREVO] settings could not be stored locally', error)
  }
}

// ---- The audit of this screen -------------------------------------------

/**
 * Who to stamp on a change.
 *
 * The membership row is the identity the write was gated on, so the log names whoever the
 * roster recognises rather than the display name typed into the account card — the same name
 * the Team activity feed prints, so the two registers cannot tell two stories about one edit.
 * The account field is the exception: changing it moves the very address the row is matched
 * on, so by the time the write lands `getActor()` would answer with whoever the *new* address
 * belongs to. There the author is read from the record being replaced.
 */
function changeAuthor(before, fields) {
  const touchesAccount = fields.some((field) => field === 'account' || field.startsWith('account'))
  if (touchesAccount && before?.account?.name) return before.account.name
  return getActor()?.name ?? getCurrentUser()?.name ?? 'Somebody'
}

/**
 * Records what a save actually changed, field by field.
 *
 * The Settings page is the one place where an edit has no visible consequence on
 * screen — a currency change shows up on a report tomorrow — so the change has to
 * be written down at the moment it happens. Old values are kept, because "who set
 * this to KES, and what was it before" is the question an audit trail answers.
 */
function logChanges(before, after, fields, action) {
  const actor = changeAuthor(before, fields)
  const stamp = new Date().toISOString()
  const entries = fields
    .map((field) => ({
      id: `${stamp}-${field}`,
      at: stamp,
      actor,
      action,
      field,
      from: labelFor(before, field),
      to: labelFor(after, field),
    }))
    .filter((entry) => entry.from !== entry.to)
  if (!entries.length) return 0
  record.changes = [...entries, ...record.changes].slice(0, CHANGE_LOG_LIMIT)
  return entries.length
}

function labelFor(state, field) {
  if (field === 'preferences') {
    const muted = mutedPreferenceLabels(state.preferences)
    return muted.length ? `${muted.length} type(s) switched off` : 'Every alert type arrives'
  }
  if (field === 'logo') return state.logo ? 'A logo is set' : 'No logo'
  // One box of the account card, named by the vocabulary module. Logging the account as a
  // single blob would hide a job-title or phone edit behind fields that did not move.
  const box = ACCOUNT_FIELDS.find((spec) => spec.field === field)
  if (box) {
    const value = state.account?.[box.key]
    return value == null || value === '' ? 'Nothing on file' : String(value)
  }
  if (field === 'account') return [state.account?.name, state.account?.email].filter(Boolean).join(' · ')
  const value = state[field] ?? state.profile?.[field]
  return value == null || value === '' ? 'Nothing on file' : String(value)
}

// ---- Guards -------------------------------------------------------------

/**
 * Every write runs through here: a business must exist, the actor must have a row on this
 * workspace, and that row must hold the capability. The refusal is an error the page shows,
 * not a toast the page chooses to raise, so no caller can forget to check.
 *
 * The middle case is called out on its own because it is a different fact from the last one,
 * and the two need different answers: a Staff member asks an Owner to do it, while an account
 * the roster does not hold has nobody to ask — and a page told it "your role does not include
 * that" would send a person to the wrong colleague.
 */
function guard(permission, what) {
  if (!ensureLoaded()) {
    throw new PermissionError(`Sign in to a business before changing ${what}.`)
  }
  if (!getActor()) {
    throw new PermissionError(
      `No membership row on this session answers for you, so ${what} cannot be changed from here.`,
    )
  }
  if (!canNow(permission)) {
    throw new PermissionError(`Your role does not include changing ${what}. Ask an Owner or an Administrator.`)
  }
}

// ---- Reads --------------------------------------------------------------

export async function fetchSettings() {
  await delay(READ_LATENCY_MS)
  if (!ensureLoaded()) {
    return {
      ...blankPayload(),
      limits: ['No business is on this session, so there is no workspace to configure.'],
    }
  }
  if (isSupabaseConfigured) await loadFromDb()
  const state = snapshot()
  return {
    ...state,
    canManage: canNow('settings.manage'),
    limits: settingsLimits({
      supabaseConfigured: isSupabaseConfigured,
      logoStored: state.logo.set,
      timeZone: state.regional.timeZoneChosen ? state.regional.timeZone : null,
      storedAt: state.savedAt,
    }),
  }
}

const blankPayload = () => ({
  businessId: null,
  profile: blank().profile,
  regional: {
    currency: 'USD',
    currencyChosen: false,
    currencySource: 'system default',
    locale: 'en-US',
    localeChosen: false,
    timeZone: null,
    timeZoneChosen: false,
    effectiveZone: timeZoneFacts(guessTimeZone()),
    browserZone: guessTimeZone(),
    sameZone: true,
    dateFormat: 'll',
  },
  logo: { src: null, bytes: null, set: false },
  account: {
    ...blank().account,
    initials: initialsOf(blank().account.name),
    authEmail: getAuthIdentity()?.email ?? null,
    heldIn: isSupabaseConfigured ? 'the auth user' : 'this browser',
  },
  preferences: defaultNotificationPreferences(),
  muted: [],
  changes: [],
  savedAt: null,
  persistedIn: isSupabaseConfigured ? 'PostgreSQL' : 'this browser',
  source: isSupabaseConfigured ? 'supabase' : 'demo',
  syncFailure: null,
  canManage: false,
  limits: [],
})

// ---- Writes -------------------------------------------------------------

const mutate = (produce) =>
  new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        resolve(produce())
      } catch (error) {
        reject(error)
      }
    }, WRITE_LATENCY_MS)
  })

/**
 * Saves the business profile and the regional format together.
 *
 * Only the keys a patch actually names are written. A form that posts just the
 * currency must not blank the registration number it never displayed, so every
 * field reads `patch.key === undefined ? what is stored : what was given` — and
 * clearing a field on purpose still works, by sending an empty string.
 */
export function saveProfile(patch = {}) {
  const picked = (key, current) => (patch[key] === undefined ? current : trimmed(patch[key]))
  return mutate(() => {
    guard('settings.manage', 'the business profile')
    const next = {
      ...record,
      profile: {
        ...record.profile,
        name: picked('name', record.profile.name),
        legalId: picked('legalId', record.profile.legalId),
        industry: picked('industry', record.profile.industry),
        email: picked('email', record.profile.email),
        phone: picked('phone', record.profile.phone),
        website: picked('website', record.profile.website),
        address: picked('address', record.profile.address),
      },
      currency: picked('currency', record.currency),
      locale: picked('locale', record.locale),
      timeZone: picked('timeZone', record.timeZone),
      dateFormat: picked('dateFormat', record.dateFormat) ?? 'll',
    }

    const verdict = validateProfile({ ...next.profile, ...next })
    if (!verdict.ok) {
      const first = verdict.fields[0]
      throw Object.assign(new Error(verdict.errors[first]), { name: 'SettingsValidationError', fields: verdict.errors })
    }

    const before = record
    const touched = [
      'name',
      'legalId',
      'industry',
      'email',
      'phone',
      'website',
      'address',
      'currency',
      'locale',
      'timeZone',
      'dateFormat',
    ].filter((field) => labelFor(before, field) !== labelFor(next, field))

    record = next
    record.savedAt = new Date().toISOString()
    logChanges(before, record, touched, 'changed')
    writeStorage()
    pushToDb()
    changed.emit({ kind: 'profile', fields: touched })
    return payloadAfter(touched)
  })
}

/** A restore-the-defaults escape for a format a person regretted choosing. */
export function clearRegionalOverrides() {
  return mutate(() => {
    guard('settings.manage', 'the regional format')
    const before = record
    record = { ...record, currency: null, locale: null, timeZone: null, dateFormat: 'll' }
    record.savedAt = new Date().toISOString()
    logChanges(before, record, ['currency', 'locale', 'timeZone', 'dateFormat'], 'reset')
    writeStorage()
    pushToDb()
    changed.emit({ kind: 'regional' })
    return payloadAfter(['currency', 'locale', 'timeZone', 'dateFormat'])
  })
}

/** Stores a logo as a data URL, validated before anything is read. */
export function uploadLogo(file) {
  const problem = logoProblem(file)
  if (problem) return Promise.reject(Object.assign(new Error(problem), { name: 'SettingsValidationError' }))
  // Checked before the file is read: a browser should not have to hand over an image the
  // workspace is going to refuse to store.
  try {
    guard('settings.manage', 'the business logo')
  } catch (failure) {
    return Promise.reject(failure)
  }
  return readAsDataUrl(file)
    .then((dataUrl) =>
      mutate(() => {
        const before = record
        record = { ...record, logo: dataUrl }
        record.savedAt = new Date().toISOString()
        logChanges(before, record, ['logo'], 'changed')
        writeStorage()
        pushToDb()
        changed.emit({ kind: 'logo' })
        return payloadAfter(['logo'])
      }),
    )
}

export function removeLogo() {
  return mutate(() => {
    guard('settings.manage', 'the business logo')
    const before = record
    record = { ...record, logo: null }
    record.savedAt = new Date().toISOString()
    logChanges(before, record, ['logo'], 'removed')
    writeStorage()
    pushToDb()
    changed.emit({ kind: 'logo' })
    return payloadAfter(['logo'])
  })
}

/** Alert routing: which of the six types still reaches the inbox. */
export function savePreferences(next = {}) {
  return mutate(() => {
    guard('settings.manage', 'the alert routing')
    const before = record
    record = { ...record, preferences: withPreferenceDefaults(next) }
    record.savedAt = new Date().toISOString()
    logChanges(before, record, ['preferences'], 'changed')
    writeStorage()
    pushToDb()
    changed.emit({ kind: 'preferences' })
    return payloadAfter(['preferences'])
  })
}

/**
 * The signed-in person's own details. Any member may change these.
 *
 * The address is the one field with consequences: it is how `teamService` finds the
 * membership row that answers for this session, and with Supabase connected it is the
 * provider's field, not ours, so the write goes through `auth.updateUser` first and may
 * wait for a confirmation click before it takes effect. Saying so is the difference
 * between a form and a lie — in demo mode the same edit moves the session's identity
 * immediately, which is why the card warns before it is saved rather than after.
 */
export function saveAccount(patch = {}) {
  const picked = (key, current) => (patch[key] === undefined ? current : trimmed(patch[key]))
  return mutate(async () => {
    if (!ensureLoaded()) throw new PermissionError('Sign in before editing your account.')
    const next = {
      ...record.account,
      name: picked('name', record.account.name),
      email: picked('email', record.account.email),
      phone: picked('phone', record.account.phone),
      title: picked('title', record.account.title),
    }
    const verdict = validateAccount(next)
    if (!verdict.ok) {
      const first = verdict.fields[0]
      throw Object.assign(new Error(verdict.errors[first]), { name: 'SettingsValidationError', fields: verdict.errors })
    }

    const storedEmail = String(record.account.email ?? '').toLowerCase()
    const emailChanged = Boolean(next.email) && next.email.toLowerCase() !== storedEmail
    let authNote = null
    if (emailChanged && isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.updateUser({ email: next.email })
      if (error) {
        throw Object.assign(new Error(error.message), {
          name: 'SettingsValidationError',
          fields: { email: error.message },
        })
      }
      if (data?.user?.confirmation_sent_at) {
        authNote = `Supabase sent a confirmation link to ${next.email}. The address changes once it is clicked, until then the roster still answers for the old one.`
      }
    }

    const before = record
    record = { ...record, account: next }
    record.savedAt = new Date().toISOString()
    // One log line per box that actually moved, so an audit trail is not written for a save
    // that changed nothing and a changed box is never left out of it.
    const moved = movedAccountFields(before.account, next)
    logChanges(before, record, moved, 'changed')
    writeStorage()
    pushToDb()
    changed.emit({ kind: 'account' })
    return { ...payloadAfter(moved), authNote, emailChanged }
  })
}

/**
 * Password change. There is no password to change without an auth provider, so
 * the honest answer is a refusal that names the reason — and a real reset request
 * the moment Supabase is configured.
 */
export function requestPasswordReset() {
  return mutate(async () => {
    const email = record?.account?.email ?? null
    if (!isSupabaseConfigured || !supabase) {
      return {
        sent: false,
        reason:
          'Demo mode has no authentication provider, so there is no password to reset. This button runs supabase.auth.resetPasswordForEmail once a project is connected.',
      }
    }
    if (!email) {
      return { sent: false, reason: 'Your account has no email address on file to send a reset link to.' }
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/settings`,
    })
    if (error) return { sent: false, reason: error.message }
    return { sent: true, reason: `A reset link was sent to ${email}.` }
  })
}

function payloadAfter(fields) {
  const state = snapshot()
  return {
    ...state,
    changedFields: fields,
    canManage: canNow('settings.manage'),
    limits: settingsLimits({
      supabaseConfigured: isSupabaseConfigured,
      logoStored: state.logo.set,
      timeZone: state.regional.timeZoneChosen ? state.regional.timeZone : null,
      storedAt: state.savedAt,
    }),
  }
}

/** What a changed field is called in a toast. Kept in the vocabulary module. */
export { fieldLabel } from '@/utils/settings'

// ---- Helpers -------------------------------------------------------------

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (typeof FileReader !== 'function') {
      reject(new Error('This browser cannot read the chosen file.'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('The file could not be read.'))
    reader.readAsDataURL(file)
  })
}

/** For the settings page's own audit card: the trail in the order it happened. */
export function recentSettingsChanges(limit = 6) {
  if (!ensureLoaded()) return []
  return record.changes.slice(0, limit).map((entry) => ({
    ...entry,
    whenLabel: entry.at ? formatStamp(new Date(entry.at)) : '—',
  }))
}
