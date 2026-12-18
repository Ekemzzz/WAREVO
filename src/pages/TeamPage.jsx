import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Hourglass,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldCheck,
  UserPlus,
  UsersRound,
  WifiOff,
} from 'lucide-react'

import {
  AccessNote,
  Button,
  Card,
  ConfirmDialog,
  DisclosureList,
  EmptyState,
  SkeletonStatCard,
  SkeletonTable,
  Tabs,
} from '@/components/common'
import {
  ActivityFeed,
  ChangeRoleDialog,
  InviteDialog,
  InvitesPanel,
  MemberDetail,
  PermissionsDialog,
  RolesExplainer,
  TeamStats,
  blankInvite,
  buildMemberColumns,
} from '@/components/team'
import PageHeader from '@/components/layout/PageHeader'
import { RecordTable } from '@/components/table/RecordTable'
import { useToast } from '@/context/ToastContext'
import { useTeam } from '@/hooks/useTeam'
import {
  MEMBER_STATUSES,
  ROLE_LIST,
  can,
  canEditPermissions,
  canRemoveMember,
  canTouchMember,
  describeRoleChange,
  invitationMessage,
  missingCapability,
  ownersOn,
  resendWindow,
  roleChoices,
  roleLabel,
} from '@/utils/team'

// What a roster row is searched by. The role is filtered, not typed. 
const SEARCH_KEYS = ['name', 'email', 'note', 'legacyRole']

// The address is the key, so the toast can name the row without guessing a person. 
const label = (row) => row?.name || row?.email || 'That member'
const refusalTone = (failure) =>
  ['PermissionError', 'TeamValidationError'].includes(failure?.name) ? 'warning' : 'danger'

export default function TeamPage() {
  const { push } = useToast()
  const {
    status,
    error,
    busy,
    reload,
    members,
    invites,
    actor,
    stats,
    activity,
    canInvite,
    scopedOut,
    limits,
    persistedIn,
    may,
    invite,
    resend,
    revoke,
    changeRole,
    setPermissions,
    setStatus,
    remove,
  } = useTeam()

  const [tab, setTab] = useState('roster')
  const [inviteOpen, setInviteOpen] = useState(false)
  const [draft, setDraft] = useState(blankInvite)
  const [inviteErrors, setInviteErrors] = useState({})
  const [roleTargetId, setRoleTargetId] = useState(null)
  const [permissionTargetId, setPermissionTargetId] = useState(null)
  const [detail, setDetail] = useState(null)
  const [confirm, setConfirm] = useState(null)

  const rows = useMemo(() => [...members, ...invites], [members, invites])
  const target = (id) => rows.find((row) => String(row.id) === String(id)) ?? null
  const roleTarget = target(roleTargetId)
  const permissionTarget = target(permissionTargetId)
  const detailMember = target(detail?.id)

  // The Owner rule lives on the row, not on the role, so both pickers need the count of
  // *other* Owner rows: an invitation may never add a second one, and a role move may only
  // hand the role over from the row that currently holds it.
  const ownersElsewhere = (member) =>
    ownersOn(rows).filter((row) => String(row.id) !== String(member?.id)).length

  const choices = (member = null) => roleChoices(actor, { ownersElsewhere: ownersElsewhere(member) })

  /** Locked with the register's sentence rather than hidden. */
  const lock = (verdict) => (verdict.ok ? null : verdict.reason)

  const inviteLock = !actor
    ? 'The roster holds no active row for this session’s address, so no change here could be attributed to anybody.'
    : canInvite
      ? null
      : missingCapability('team.invite')

  const roleFilter = useMemo(
    () => ROLE_LIST.filter((role) => members.some((row) => row.role === role.value)),
    [members],
  )
  const statusFilter = useMemo(
    () =>
      [...new Set(members.map((row) => row.status))]
        .filter((value) => MEMBER_STATUSES[value])
        .map((value) => ({ value, label: MEMBER_STATUSES[value].label })),
    [members],
  )

  // ---- Writes -------------------------------------------------------------

  const openInvite = () => {
    setDraft(blankInvite())
    setInviteErrors({})
    setInviteOpen(true)
  }

  const setDraftField = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setInviteErrors((current) => ({ ...current, [key]: undefined }))
  }

  const submitInvite = async () => {
    try {
      const result = await invite(draft)
      setInviteOpen(false)
      setDraft(blankInvite())
      setTab('invites')
      push({
        title: 'Invitation recorded',
        description: invitationMessage(result.member),
        tone: 'success',
      })
    } catch (failure) {
      if (failure?.fields) {
        setInviteErrors(failure.fields)
        push({
          title: 'The invitation was not recorded',
          description: Object.values(failure.fields)[0] ?? failure.message,
          tone: 'warning',
        })
        return
      }
      push({
        title: 'The invitation was not recorded',
        description: failure?.message ?? 'The write did not go through, so no row was added.',
        tone: refusalTone(failure),
      })
    }
  }

  const submitRole = async (role) => {
    const member = roleTarget
    if (!member) return
    try {
      const result = await changeRole(member.id, role)
      setRoleTargetId(null)
      push({
        title: `${label(member)} is now ${roleLabel(result.member.role)}`,
        description: result.summary ?? describeRoleChange(member.role, role),
        tone: 'success',
      })
    } catch (failure) {
      push({
        title: 'The role was not changed',
        description: failure?.message ?? 'The row keeps the role it had.',
        tone: refusalTone(failure),
      })
    }
  }

  const submitPermissions = async (overrides) => {
    const member = permissionTarget
    if (!member) return
    try {
      const result = await setPermissions(member.id, overrides)
      setPermissionTargetId(null)
      const granted = overrides.grants.length
      const withheld = overrides.restrictions.length
      const parts = []
      if (granted) parts.push(`${granted} granted beyond ${roleLabel(result.member.role)}`)
      if (withheld) parts.push(`${withheld} withheld from it`)
      push({
        title: `Permissions saved for ${label(member)}`,
        description: `${result.member.capabilities.length} capabilities in force${
          parts.length
            ? `, ${parts.join(' and ')}.`
            : `, exactly what ${roleLabel(result.member.role)} carries, with nothing added to the row.`
        }`,
        tone: 'success',
      })
    } catch (failure) {
      push({
        title: 'The permissions were not saved',
        description: failure?.message ?? 'The row keeps the overrides it had.',
        tone: refusalTone(failure),
      })
    }
  }

  /**
   * A refusal that is already known is said before the write is attempted, because the
   * sentence comes from the same guard the service runs. When the guard passes, the service
   * still decides — and its refusal is what reaches the toast.
   */
  const changeStatus = async (member, next) => {
    if (!member) return
    const verdict = canTouchMember(actor, member)
    if (!verdict.ok) {
      push({ title: 'That member is out of reach', description: verdict.reason, tone: 'warning' })
      return
    }
    try {
      await setStatus(member.id, next)
      push({
        title: next === 'suspended' ? `${label(member)} suspended` : `${label(member)} restored`,
        description:
          next === 'suspended'
            ? 'The row stays on the roster and so does everything they recorded, access simply stops.'
            : 'Their role and personal permissions come back exactly as they were left.',
        tone: next === 'suspended' ? 'warning' : 'success',
      })
    } catch (failure) {
      push({
        title: 'Access was not changed',
        description: failure?.message ?? 'The row keeps the status it had.',
        tone: refusalTone(failure),
      })
    }
  }

  const confirmRemove = async () => {
    const member = confirm?.member
    setConfirm(null)
    if (!member) return
    try {
      const result = await remove(member.id)
      if (detail?.id === member.id) setDetail(null)
      push({
        title: `${label(member)} removed`,
        description: result.note ?? 'Their records stay in the ledger under their name.',
        tone: 'success',
      })
    } catch (failure) {
      push({
        title: 'Nobody was removed',
        description: failure?.message ?? 'The roster still holds the row.',
        tone: refusalTone(failure),
      })
    }
  }

  const confirmRevoke = async () => {
    const member = confirm?.member
    setConfirm(null)
    if (!member) return
    try {
      await revoke(member.id)
      push({
        title: 'Invitation cancelled',
        description: `${member.email} is not a member of this workspace. The row is marked cancelled and holds nothing, and the address is free for a fresh invitation.`,
        tone: 'success',
      })
    } catch (failure) {
      push({
        title: 'The invitation stands',
        description: failure?.message ?? 'The row keeps the state it had.',
        tone: refusalTone(failure),
      })
    }
  }

  const askRemove = (member) => {
    const verdict = canRemoveMember(actor, member, rows)
    if (!verdict.ok) {
      push({ title: 'That row cannot be removed', description: verdict.reason, tone: 'warning' })
      return
    }
    setDetail(null)
    setConfirm({
      kind: 'remove',
      member,
      title: `Remove ${label(member)} from the workspace?`,
      message: `The membership row is deleted, so ${member.email} loses access on their next request. Everything they recorded, invoices, receipts, movements, stays in the register under their name. Their personal overrides go with the row.`,
      confirmLabel: 'Remove member',
    })
  }

  const askRevoke = (member) => {
    if (!actor) {
      push({
        title: 'The invitation cannot be cancelled',
        description: inviteLock,
        tone: 'warning',
      })
      return
    }
    if (!can(actor, 'team.manage')) {
      push({
        title: 'The invitation cannot be cancelled',
        description: missingCapability('team.manage'),
        tone: 'warning',
      })
      return
    }
    setConfirm({
      kind: 'revoke',
      member,
      title: `Cancel the invitation for ${member.email}?`,
      message: 'The row is marked revoked and holds nothing: it is not a member, and no sign-in with that address will be answered by it. The address is then free for a fresh invitation.',
      confirmLabel: 'Cancel invitation',
    })
  }

  const sendAgain = async (member) => {
    const window = resendWindow(member)
    if (!window.ok) {
      push({ title: 'The offer still stands', description: window.reason, tone: 'warning' })
      return
    }
    try {
      const result = await resend(member.id)
      push({
        title: 'Invitation renewed',
        description: invitationMessage(result.member),
        tone: 'success',
      })
    } catch (failure) {
      push({
        title: 'The invitation was not renewed',
        description: failure?.message ?? 'The offer keeps the date it had.',
        tone: refusalTone(failure),
      })
    }
  }

  /** The line under an invitation in the panel, in the register's words. */
  const inviteRefusal = (kind, member) => {
    if (!actor) return 'No active membership row answers for this session.'
    if (kind === 'resend') {
      if (!canInvite) return missingCapability('team.invite')
      const window = resendWindow(member)
      return window.ok ? null : window.reason
    }
    if (!can(actor, 'team.manage')) return missingCapability('team.manage')
    return null
  }

  const columns = useMemo(
    () =>
      buildMemberColumns({
        onOpen: (row, focus = 'membership') => setDetail({ id: row.id, focus }),
        onChangeRole: (row) => setRoleTargetId(row.id),
        onPermissions: (row) => setPermissionTargetId(row.id),
        onToggleStatus: (row, next) => changeStatus(row, next),
        onRemove: askRemove,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actor, members],
  )

  return (
    <div>
      <PageHeader
        title="Team"
        description="Who belongs to this workspace, the role their row carries, and what happens when access stops."
      >
        <Link
          to="/settings"
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-edge px-4 text-sm text-mute transition-colors hover:border-teal/60 hover:bg-accent/5 hover:text-ink"
        >
          <Settings className="h-4 w-4" />
          Workspace settings
        </Link>
        <Button onClick={openInvite} disabled={status !== 'ready'}>
          <UserPlus className="h-4 w-4" />
          Invite staff
        </Button>
      </PageHeader>

      {status === 'loading' && (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <SkeletonStatCard key={index} />
            ))}
          </section>
          <section className="mt-6" aria-busy="true">
            <SkeletonTable rows={6} columns={5} />
          </section>
        </>
      )}

      {status === 'error' && (
        <EmptyState
          icon={WifiOff}
          title="The roster could not be read"
          description={error?.message ?? 'The membership query did not return.'}
        >
          <Button onClick={reload}>
            <RefreshCw className="h-4 w-4" />
            Try again
          </Button>
        </EmptyState>
      )}

      {status === 'ready' && (
        <>
          <TeamStats stats={stats} />

          {!actor && (
            <div className="mt-4">
              <AccessNote>
                {inviteLock} The roster below is still readable, because who holds a workspace is
                the information a locked-out person needs most.
              </AccessNote>
            </div>
          )}

          <div className="mt-6">
            <Tabs
              value={tab}
              onChange={setTab}
              fill
              items={[
                { value: 'roster', label: 'Roster', icon: UsersRound, count: members.length },
                { value: 'invites', label: 'Invitations', icon: Hourglass, count: invites.length },
                { value: 'roles', label: 'Roles & rules', icon: ShieldCheck },
                { value: 'activity', label: 'Activity', icon: ScrollText, count: activity.length },
              ]}
            />
          </div>

          {scopedOut > 0 && (
            <p className="mt-3 flex items-center gap-2 text-xs text-mute/70">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-teal-soft" />
              {scopedOut} membership row{scopedOut === 1 ? '' : 's'} on this register belong
              {scopedOut === 1 ? 's' : ''} to another business, filtered out before the page ever
              saw them, which is what row level security does for every reader.
            </p>
          )}

          {tab === 'roster' && (
            <section className="mt-4">
              {members.length === 0 ? (
                <EmptyState
                  icon={UsersRound}
                  title="Nobody is on this roster yet"
                  description="An invitation puts the first row here. Until then the workspace has no member to give a role to, and every record is filed under whoever signs in first."
                >
                  <Button onClick={openInvite}>
                    <UserPlus className="h-4 w-4" />
                    Invite the first member
                  </Button>
                </EmptyState>
              ) : (
                <RecordTable
                  title="Workspace roster"
                  subtitle={`${members.length} member${members.length === 1 ? '' : 's'} · role, reach and last seen`}
                  columns={columns}
                  rows={members}
                  searchKeys={SEARCH_KEYS}
                  searchPlaceholder="Search name, address, note or an older role label…"
                  initialSort={{ key: 'role', dir: 'asc' }}
                  pageSize={10}
                  pageSizeOptions={[10, 25, 50]}
                  filters={[
                    {
                      key: 'role',
                      allLabel: 'All Roles',
                      options: roleFilter.map((role) => ({ value: role.value, label: role.label })),
                      ariaLabel: 'Filter by role',
                    },
                    {
                      key: 'status',
                      allLabel: 'Any Access',
                      options: statusFilter,
                      ariaLabel: 'Filter by access',
                    },
                  ]}
                  actions={
                    <Button variant="secondary" size="sm" onClick={openInvite}>
                      <UserPlus className="h-3.5 w-3.5" />
                      Invite
                    </Button>
                  }
                />
              )}
              <p className="mt-2 text-[11px] leading-5 text-mute/80">
                Invitations are listed on their own tab, because an unanswered offer is not a
                member: the row exists, the account does not, and it holds no access until a sign-in
                matches the address it names.
              </p>
            </section>
          )}

          {tab === 'invites' && (
            <section className="mt-4">
              <InvitesPanel
                invites={invites}
                busy={busy}
                refusalFor={inviteRefusal}
                onOpen={(row) => setDetail({ id: row.id, focus: 'membership' })}
                onResend={sendAgain}
                onRevoke={askRevoke}
                action={
                  <Button variant="secondary" size="sm" onClick={openInvite}>
                    <UserPlus className="h-3.5 w-3.5" />
                    New invitation
                  </Button>
                }
              />
            </section>
          )}

          {tab === 'roles' && <RolesExplainer actor={actor} className="mt-4" />}

          {tab === 'activity' && (
            <Card
              title="Roster changes"
              subtitle="One line per write that went through, newest first."
              className="mt-4"
              bodyClassName="p-5"
            >
              <ActivityFeed activity={activity} />
            </Card>
          )}

          <div className="mt-6">
            <DisclosureList
              title="How this roster is governed"
              items={[
                ...limits,
                may('team.manage')
                  ? null
                  : 'Reading the roster needs no capability beyond holding a membership row: knowing who runs a workspace is not the same as being able to change it.',
                `These rows are kept in ${persistedIn ?? 'an unknown place'}, and the same rules are written a third time as policies and a trigger in supabase/migrations/20261213120000_team_and_settings.sql.`,
              ]}
            />
          </div>
        </>
      )}

      <InviteDialog
        open={inviteOpen}
        values={draft}
        errors={inviteErrors}
        choices={choices()}
        busy={busy}
        allowed={!inviteLock}
        lockedReason={inviteLock}
        persistedIn={persistedIn}
        onChange={setDraftField}
        onClose={() => setInviteOpen(false)}
        onSubmit={submitInvite}
      />

      <ChangeRoleDialog
        open={Boolean(roleTarget)}
        member={roleTarget}
        choices={choices(roleTarget)}
        busy={busy}
        allowed={Boolean(actor) && canTouchMember(actor, roleTarget).ok}
        lockedReason={roleTarget ? lock(canTouchMember(actor, roleTarget)) : null}
        onClose={() => setRoleTargetId(null)}
        onSubmit={submitRole}
      />

      <PermissionsDialog
        open={Boolean(permissionTarget)}
        member={permissionTarget}
        busy={busy}
        allowed={Boolean(actor) && canEditPermissions(actor, permissionTarget).ok}
        lockedReason={
          permissionTarget ? lock(canEditPermissions(actor, permissionTarget)) : null
        }
        onClose={() => setPermissionTargetId(null)}
        onSave={submitPermissions}
      />

      <MemberDetail
        open={Boolean(detailMember)}
        member={detailMember}
        focus={detail?.focus ?? 'membership'}
        busy={busy}
        onClose={() => setDetail(null)}
        onEditRole={(member) => {
          setDetail(null)
          setRoleTargetId(member.id)
        }}
        onEditPermissions={(member) => {
          setDetail(null)
          setPermissionTargetId(member.id)
        }}
        onToggleStatus={changeStatus}
        onRemove={askRemove}
      />

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={confirm?.kind === 'revoke' ? confirmRevoke : confirmRemove}
        title={confirm?.title ?? ''}
        message={confirm?.message}
        confirmLabel={confirm?.confirmLabel}
        tone="danger"
        busy={busy}
      />
    </div>
  )
}
