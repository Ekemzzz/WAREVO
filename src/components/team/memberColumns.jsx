import { Ban, CircleCheck, Eye, KeyRound, MoreVertical, ShieldCheck, Trash2, UserCog } from 'lucide-react'

import { Dropdown, DropdownItem, IconButton } from '@/components/common'
import { cn } from '@/utils/cn'
import { parseDate } from '@/utils/date'
import { roleRank } from '@/utils/team'
import { CapabilityBar, MemberAvatar, MemberStatusChip, OverrideTag, RoleBadge, seenLabel } from './meta'


//  The roster as a table.

//  A row shows the three facts that actually decide what a colleague can do — the role,
//  the overrides on top of it, and whether the account is live — and every action is
//  offered whether or not the actor may perform it. The page runs the same guard as the
//  service, so a refusal arrives as the register's own sentence rather than as a control
//  that vanished: an interface that hides what is not allowed teaches nobody why, and it
//  is the frontend guess the whole module is built to avoid.
 
export function buildMemberColumns({ onOpen, onChangeRole, onPermissions, onToggleStatus, onRemove }) {
  return [
    {
      key: 'name',
      label: 'Member',
      sortable: true,
      render: (row) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <MemberAvatar member={row} size="sm" />
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onOpen?.(row)}
              className="max-w-full truncate rounded text-left font-medium text-teal-soft transition-colors hover:text-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
            >
              {row.name}
            </button>
            <p className="truncate text-xs text-mute/70">
              {row.email}
              {row.isSelf && <span className="ml-1 text-accent">· you</span>}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      label: 'Role and reach',
      sortable: true,
      sortValue: (row) => roleRank(row.role),
      render: (row) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <RoleBadge role={row.role} />
            <OverrideTag member={row} />
          </div>
          <CapabilityBar member={row} className="mt-1.5" />
          {row.legacyRole && (
            <p className="mt-1 truncate text-[11px] text-mute/60">Was “{row.legacyRole}” before this vocabulary</p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Access',
      sortable: true,
      render: (row) => (
        <div className="min-w-0">
          <MemberStatusChip member={row} />
          <p className={cn('mt-1 truncate text-[11px]', row.userId ? 'text-mute/70' : 'text-warning/80')}>
            {row.userId ? 'Linked to a sign-in' : 'No account linked yet'}
          </p>
          {row.note && <p className="mt-0.5 truncate text-[11px] text-mute/60">{row.note}</p>}
        </div>
      ),
    },
    {
      key: 'lastActive',
      label: 'Last seen',
      sortable: true,
      sortValue: (row) => (row.lastActive ? (parseDate(row.lastActive)?.getTime() ?? 0) : 0),
      defaultDir: 'desc',
      render: (row) => <span className="text-xs text-mute/80">{seenLabel(row)}</span>,
    },
    {
      key: 'actions',
      label: '',
      className: 'w-12',
      align: 'right',
      render: (row) => (
        <Dropdown
          panelClassName="w-56 p-1.5"
          trigger={({ toggle, open }) => (
            <IconButton
              onClick={toggle}
              aria-label={`Actions for ${row.name}`}
              aria-expanded={open}
              className="ml-auto"
            >
              <MoreVertical className="h-4 w-4" />
            </IconButton>
          )}
        >
          {({ close }) => (
            <>
              <DropdownItem
                icon={Eye}
                label="View member"
                onClick={() => {
                  close()
                  onOpen?.(row)
                }}
              />
              <DropdownItem
                icon={UserCog}
                label="Assign a role"
                onClick={() => {
                  close()
                  onChangeRole?.(row)
                }}
              />
              <DropdownItem
                icon={ShieldCheck}
                label="Manage permissions"
                onClick={() => {
                  close()
                  onPermissions?.(row)
                }}
              />
              {row.status === 'suspended' ? (
                <DropdownItem
                  icon={CircleCheck}
                  label="Restore access"
                  onClick={() => {
                    close()
                    onToggleStatus?.(row, 'active')
                  }}
                />
              ) : (
                <DropdownItem
                  icon={Ban}
                  label="Suspend access"
                  onClick={() => {
                    close()
                    onToggleStatus?.(row, 'suspended')
                  }}
                />
              )}
              <div className="my-1 border-t border-edge" />
              <DropdownItem
                icon={KeyRound}
                label="See exactly what they can reach"
                onClick={() => {
                  close()
                  onOpen?.(row, 'capabilities')
                }}
              />
              <DropdownItem
                icon={Trash2}
                label="Remove from workspace"
                danger
                onClick={() => {
                  close()
                  onRemove?.(row)
                }}
              />
            </>
          )}
        </Dropdown>
      ),
    },
  ]
}
