// The Team screen's parts: the roster table's columns, the four dialogs that change a row
// (invite, assign a role, manage permissions, view a member), the invitation panel, the
// occupancy cards, the role explainer and the roster's own audit feed.
//
// None of it decides anything. Roles, capabilities and the "may this actor do that" guards
// live in src/utils/team.js — the same module teamService refuses a write with and the same
// rules the migration mirrors in row level security — so a badge, a disabled control and a
// policy can never drift apart into three different stories about who owns the workspace.
export { ActivityFeed } from './ActivityFeed'
export { ChangeRoleDialog } from './ChangeRoleDialog'
export { InviteDialog, blankInvite, inviteReady } from './InviteDialog'
export { InvitesPanel } from './InvitesPanel'
export { MemberDetail } from './MemberDetail'
export {
  CapabilityBar,
  MemberAvatar,
  MemberStatusChip,
  OverrideTag,
  RoleBadge,
  RoleTile,
  capabilityRatio,
  roleBadgeTone,
  seenLabel,
} from './meta'
export {
  PermissionsDialog,
  permissionDelta,
  toPermissionOverrides,
  toPermissionState,
} from './PermissionsDialog'
export { RolePicker } from './RolePicker'
export { RolesExplainer } from './RolesExplainer'
export { TeamStats } from './TeamStats'
export { buildMemberColumns } from './memberColumns'
