import { NavLink } from 'react-router-dom'

import { Tooltip } from '@/components/common'
import { cn } from '@/utils/cn'


const rowClass = (collapsed, active, tone = 'link') =>
  cn(
    'group relative flex h-10 items-center gap-3 rounded-lg text-sm font-medium transition-colors',
    collapsed ? 'justify-center px-0' : 'px-3',
    active
      ? 'bg-teal/15 text-teal-soft'
      : tone === 'danger'
        ? 'text-mute/70 hover:bg-danger/10 hover:text-danger'
        : 'text-mute hover:bg-white/5 hover:text-ink',
  )

const iconClass = 'h-[18px] w-[18px] shrink-0'

// Route link: teal active fill, left accent rail and an optional count badge.
export function NavItem({ item, collapsed, onNavigate }) {
  const { to, label, icon: Icon, end, badge } = item

  const link = (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      aria-label={collapsed ? label : undefined}
      className={({ isActive }) => rowClass(collapsed, isActive)}
    >
      {({ isActive }) => (
        <>
          <Icon className={iconClass} />
          {!collapsed && <span className="flex-1 truncate">{label}</span>}
          {!collapsed && badge && (
            <span className="rounded-full bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent-soft">
              {badge}
            </span>
          )}
          {/* Collapsed rail keeps the count as a dot instead of losing it. */}
          {collapsed && badge && (
            <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent ring-2 ring-panel" />
          )}
          {isActive && !collapsed && (
            <span className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-r-full bg-teal" />
          )}
        </>
      )}
    </NavLink>
  )

  return collapsed ? <Tooltip label={label} side="right">{link}</Tooltip> : link
}

//  Non-route row (Log out, future actions) styled exactly like a NavItem. 
export function NavAction({ icon: Icon, label, collapsed, tone = 'link', onClick }) {
  const button = (
    <button
      type="button"
      onClick={onClick}
      aria-label={collapsed ? label : undefined}
      className={rowClass(collapsed, false, tone)}
    >
      <Icon className={iconClass} />
      {!collapsed && <span className="flex-1 truncate text-left">{label}</span>}
    </button>
  )

  return collapsed ? <Tooltip label={label} side="right">{button}</Tooltip> : button
}

// Section caption ("Menu" / "General"), hidden entirely when collapsed.
export function NavGroupLabel({ children, collapsed, className }) {
  if (collapsed) {
    return <div className={cn('mx-3 my-3 border-t border-edge', className)} />
  }
  return (
    <p
      className={cn(
        'px-3 pb-1 pt-5 text-[10px] font-semibold uppercase tracking-widest text-mute/60',
        className,
      )}
    >
      {children}
    </p>
  )
}
