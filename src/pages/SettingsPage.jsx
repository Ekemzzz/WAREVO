import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bell,
  Coins,
  History,
  ImageIcon,
  RefreshCw,
  UsersRound,
  WifiOff,
} from 'lucide-react'

import {
  AccessNote,
  Badge,
  Button,
  Card,
  DisclosureList,
  EmptyState,
  Skeleton,
} from '@/components/common'
import {
  AccountCard,
  AlertRoutingCard,
  ChangeLog,
  LogoCard,
  ProfileForm,
  RegionalForm,
  SettingSection,
  SettingsSummary,
  toAccountFormState,
  toProfileFormState,
  toProfilePayload,
  toPreferencePayload,
  toRegionalFormState,
  toRegionalPayload,
} from '@/components/settings'
import PageHeader from '@/components/layout/PageHeader'
import { useActor } from '@/hooks/useActor'
import { useSettings } from '@/hooks/useSettings'
import { useToast } from '@/context/ToastContext'
import { routingImpact } from '@/services/notificationsService'
import { NOTIFICATION_TYPE_LIST } from '@/utils/notifications'
import { fieldLabel, INDUSTRIES } from '@/utils/settings'
import { missingCapability } from '@/utils/team'

export default function SettingsPage() {
  const { push } = useToast()
  const { actor, businessId } = useActor()
  const {
    status,
    error,
    busy,
    reload,
    profile,
    regional,
    logo,
    account,
    preferences,
    muted,
    changes,
    savedAt,
    canManage,
    limits,
    persistedIn,
    source,
    syncFailure,
    saveProfile,
    saveAccount,
    saveAlertRouting,
    resetRegional,
    uploadLogo,
    removeLogo,
    resetPassword,
  } = useSettings()

  const [edits, setEdits] = useState({})
  const [errors, setErrors] = useState({})
  const [authNote, setAuthNote] = useState(null)
  const [reset, setReset] = useState(null)

  const storedProfile = toProfileFormState(profile ?? {})
  const storedRegional = toRegionalFormState(regional ?? {})
  const storedAccount = toAccountFormState(account ?? {})
  const profileValues = edits.profile ?? storedProfile
  const regionalValues = edits.regional ?? storedRegional
  const accountValues = edits.account ?? storedAccount
  const preferenceDraft = edits.preferences ?? preferences

  const edit = (slot, values) => setEdits((current) => ({ ...current, [slot]: values }))

  const setField = (slot, original, key, value) => {
    edit(slot, { ...original, [key]: value })
    setErrors((current) => ({ ...current, [slot]: { ...(current[slot] ?? {}), [key]: undefined } }))
  }

  const manageLock = !actor
    ? 'The roster holds no active row for this session’s address, so nothing on this page could be attributed to anybody who may change it.'
    : canManage
      ? null
      : missingCapability('settings.manage')

  // Measured from the stored table, so a switch says how much it is holding back. 
  const impact = useMemo(
    () => (status === 'ready' ? routingImpact() : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [status, preferences],
  )

  // ---- Saves --------------------------------------------------------------

  
  //  One write path for five forms.
  
  //  `SettingsValidationError` carries a per-field map the form renders under its boxes, and
  //  `PermissionError` carries the sentence the service chose — which is the same sentence its
  //  own guard builds and, once a project is connected, the same rule the row level policies
  //  apply. Neither is rephrased here: a page that softened a refusal would be describing a
  //  different workspace than the one the database is enforcing.
   
  //  `verb` and `note` are parameters rather than extra toasts because each card is one write:
  //  announcing it twice, or announcing an account edit as a workspace edit, would report an
  //  action the service never performed. `note` stands in for the sentence about what moved when
  //  "written for this workspace" would be the wrong claim — which it is for the account card,
  //  where every field belongs to a person rather than to the business.
   
  const save = async (slot, produce, { subject, verb = 'saved', note = null }) => {
    try {
      const result = await produce()
      edit(slot, undefined)
      if (result?.authNote) setAuthNote(result.authNote)
      const moved = (result?.changedFields ?? []).map(fieldLabel)
      push({
        title: `${subject} ${verb}`,
        description: moved.length
          ? note ??
            `${
              verb === 'dropped'
                ? `${moved.join(', ')} follow the system defaults again`
                : `Written for this workspace: ${moved.join(', ')}`
            }. Every screen reads the new value on its next load.`
          : 'Nothing differed from what was already stored, so the row is unchanged.',
        tone: 'success',
      })
      return result
    } catch (failure) {
      if (failure?.fields) {
        setErrors((current) => ({ ...current, [slot]: failure.fields }))
        push({
          title: 'Nothing was saved',
          description: Object.values(failure.fields)[0] ?? 'Check the highlighted fields.',
          tone: 'warning',
        })
        return null
      }
      const refused = failure?.name === 'PermissionError'
      push({
        // Two different refusals reach here and the title has to match the one that did:
        // a role that stops short of the capability, and an address the roster holds no
        // active row for. Only the first of those has a colleague to ask.
        title: refused
          ? actor
            ? 'Your role does not cover that'
            : 'This session has no membership row'
          : 'The save failed',
        description:
          failure?.message ?? 'The write did not go through, so this page still shows what was stored before.',
        tone: refused ? 'warning' : 'danger',
      })
      return null
    }
  }

  const submitProfile = (event) => {
    event.preventDefault()
    return save('profile', () => saveProfile(toProfilePayload(profileValues)), { subject: 'Business profile' })
  }

  const submitRegional = (event) => {
    event.preventDefault()
    return save('regional', () => saveProfile(toRegionalPayload(regionalValues)), { subject: 'Regional format' })
  }

  const submitAccount = async (event) => {
    event.preventDefault()
    setAuthNote(null)
    const result = await save('account', () => saveAccount(accountValues), {
      subject: 'Account details',
      note: 'These belong to your account rather than to the workspace, so nothing about the business itself moved.',
    })
    if (result?.emailChanged && !result.authNote) {
      setAuthNote(
        'The address on the account moved. The roster matches membership on it, so the row that answers for this session may now be a different one.',
      )
    }
  }

  const submitRouting = (event) => {
    event.preventDefault()
    return save('preferences', () => saveAlertRouting(toPreferencePayload(preferenceDraft)), {
      subject: 'Alert routing',
      note: 'The routing table is read on every alert now: a type switched off stops being written and hides the rows already stored for it, which the notification centre says on screen.',
    })
  }

  const dropOverrides = () => save('regional', resetRegional, { subject: 'Regional format', verb: 'dropped' })

  const switchEverythingOn = () => {
    edit(
      'preferences',
      NOTIFICATION_TYPE_LIST.reduce(
        (acc, type) => ({ ...acc, [type.value]: { inApp: true } }),
        {},
      ),
    )
  }

  const pickLogo = async (file) => {
    try {
      await uploadLogo(file)
      push({
        title: 'Logo stored',
        description: 'It is stored on the business profile, so the sales receipt prints it from that row rather than from this browser.',
        tone: 'success',
      })
    } catch (failure) {
      push({
        title: 'The logo was not stored',
        description: failure?.message ?? 'The file was refused before anything was written.',
        tone: failure?.name === 'PermissionError' ? 'warning' : 'danger',
      })
    }
  }

  const dropLogo = async () => {
    try {
      await removeLogo()
      push({
        title: 'Logo removed',
        description: 'The sales receipt falls back to the business name alone.',
        tone: 'success',
      })
    } catch (failure) {
      push({
        title: 'The logo is still set',
        description: failure?.message ?? 'The write did not go through.',
        tone: failure?.name === 'PermissionError' ? 'warning' : 'danger',
      })
    }
  }

  const askPasswordReset = async () => {
    setReset(null)
    try {
      const verdict = await resetPassword()
      setReset(verdict)
    } catch (failure) {
      setReset({ sent: false, reason: failure?.message ?? 'The reset request did not reach the provider.' })
    }
  }

  return (
    <div>
      <PageHeader
        title="Settings"
        description="How this workspace is named, how its figures and timestamps are printed, what reaches the inbox, and who you are inside it."
      >
        <Link
          to="/team"
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-edge px-4 text-sm text-mute transition-colors hover:border-teal/60 hover:bg-accent/5 hover:text-ink"
        >
          <UsersRound className="h-4 w-4" />
          Team & roles
        </Link>
        <Button variant="secondary" onClick={reload} disabled={status === 'loading'}>
          <RefreshCw className={busy ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
          Reload
        </Button>
      </PageHeader>

      {status === 'loading' && (
        <div className="space-y-4">
          <Skeleton className="h-32 w-full rounded-xl" />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Skeleton className="h-96 rounded-xl lg:col-span-2" />
            <Skeleton className="h-96 rounded-xl" />
          </div>
        </div>
      )}

      {status === 'error' && (
        <EmptyState
          icon={WifiOff}
          title="Workspace settings could not be read"
          description={
            error?.message ??
            'The profile query did not return, so the values below would be guesses rather than what is stored.'
          }
        >
          <Button onClick={reload}>
            <RefreshCw className="h-4 w-4" />
            Try again
          </Button>
        </EmptyState>
      )}

      {status === 'ready' && (
        <>
          <SettingsSummary
            business={{ id: businessId, name: profile?.name }}
            legalId={profile?.legalId}
            persistedIn={persistedIn}
            source={source}
            savedAt={savedAt}
            changeCount={changes.length}
            canManage={canManage}
          />

          {syncFailure && (
            <div className="mt-4">
              <AccessNote>
                {syncFailure} What you see is stored on this device and the change log keeps it, but the
                workspace row has not accepted the write.
              </AccessNote>
            </div>
          )}

          {manageLock && (
            <div className="mt-4">
              <AccessNote>{manageLock}</AccessNote>
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <SettingSection
                title="Business profile"
                subtitle="The name every document, invoice and report prints. Stored on the workspace row, not on this device."
                action={
                  <Badge tone={profile?.name ? 'accent' : 'warning'}>
                    {profile?.name ? 'On file' : 'No name yet'}
                  </Badge>
                }
              >
                <ProfileForm
                  values={profileValues}
                  original={storedProfile}
                  errors={errors.profile ?? {}}
                  onChange={(key, value) => setField('profile', profileValues, key, value)}
                  onSubmit={submitProfile}
                  onRevert={() => edit('profile', undefined)}
                  busy={busy}
                  canManage={canManage}
                  lockedReason={manageLock}
                  industryOptions={INDUSTRIES}
                  plan={profile?.plan}
                />
              </SettingSection>

              <SettingSection
                title="Currency, language and time zone"
                subtitle="Four choices that decide how every other screen in the workspace prints."
                action={
                  <span className="inline-flex items-center gap-1.5 text-xs text-mute">
                    <Coins className="h-3.5 w-3.5" />
                    {regional?.currency}
                    {regional?.currencyChosen ? '' : ' · default'}
                  </span>
                }
              >
                <RegionalForm
                  values={regionalValues}
                  original={storedRegional}
                  regional={regional}
                  errors={errors.regional ?? {}}
                  onChange={(key, value) => setField('regional', regionalValues, key, value)}
                  onSubmit={submitRegional}
                  onRevert={() => edit('regional', undefined)}
                  onResetDefaults={dropOverrides}
                  busy={busy}
                  canManage={canManage}
                  lockedReason={manageLock}
                />
              </SettingSection>

              <SettingSection
                title="Notification preferences"
                subtitle="Which alert types still reach the bell and the notification centre."
                action={
                  <span className="inline-flex items-center gap-1.5 text-xs text-mute">
                    <Bell className="h-3.5 w-3.5" />
                    {muted.length
                      ? `${muted.length} type${muted.length === 1 ? '' : 's'} off`
                      : 'Every type arrives'}
                  </span>
                }
              >
                <AlertRoutingCard
                  draft={preferenceDraft}
                  stored={preferences}
                  impact={impact}
                  onChange={(type, inApp) =>
                    edit('preferences', {
                      ...preferenceDraft,
                      [type]: { ...preferenceDraft?.[type], inApp },
                    })
                  }
                  onSave={submitRouting}
                  onRevert={() => edit('preferences', undefined)}
                  onAllOn={switchEverythingOn}
                  busy={busy}
                  canManage={canManage}
                  lockedReason={manageLock}
                />
                {muted.length > 0 && (
                  <p className="text-xs leading-5 text-mute">
                    Switched off right now: {muted.join(', ')}. Those alerts are not deleted,
                    switching a type back brings its stored rows back into the inbox with it.
                  </p>
                )}
              </SettingSection>
            </div>

            <div className="space-y-4">
              <SettingSection
                title="Business logo"
                subtitle="Read by the browser, written to the workspace row."
                action={
                  <span className="inline-flex items-center gap-1.5 text-xs text-mute">
                    <ImageIcon className="h-3.5 w-3.5" />
                    {logo.set ? 'Set' : 'None'}
                  </span>
                }
              >
                <LogoCard
                  logo={logo}
                  busy={busy}
                  canManage={canManage}
                  lockedReason={manageLock}
                  onUpload={pickLogo}
                  onRemove={dropLogo}
                />
              </SettingSection>

              <SettingSection
                title="Account settings"
                subtitle="You, not the business. Every member may change these."
              >
                <AccountCard
                  values={accountValues}
                  original={storedAccount}
                  account={account}
                  actor={actor}
                  errors={errors.account ?? {}}
                  onChange={(key, value) => setField('account', accountValues, key, value)}
                  onSubmit={submitAccount}
                  onRevert={() => edit('account', undefined)}
                  busy={busy}
                  authNote={authNote}
                  onResetPassword={askPasswordReset}
                  reset={reset}
                  resetBusy={busy}
                />
              </SettingSection>

              <Card
                title="What this screen changed"
                subtitle="Field by field, with the value that was there before."
                action={
                  <span className="inline-flex items-center gap-1.5 text-xs text-mute">
                    <History className="h-3.5 w-3.5" />
                    {changes.length}
                  </span>
                }
              >
                <ChangeLog changes={changes} limit={8} />
              </Card>
            </div>
          </div>

          <div className="mt-6">
            <DisclosureList
              title="What this screen does and does not promise"
              items={[
                ...limits,
                'Warehouses and locations are not edited here. Nothing in this build stores a location of its own, the shelves a movement names live with the stock ledger, so a form on this page would have had nowhere to write.',
                'The logo is kept on the business row rather than in a Storage bucket, so it travels with the profile and counts against the same ceiling.',
                manageLock
                  ? 'Every card above stays readable while it is locked: what the workspace is called and how it prints are information a member needs even when only an Owner or an Administrator may change it.'
                  : null,
              ].filter(Boolean)}
            />
          </div>
        </>
      )}
    </div>
  )
}
