import { Lock } from 'lucide-react'

import { cn } from '@/utils/cn'
import { ROLE_LIST, rolePermissions } from '@/utils/team'
import { RoleBadge } from './meta'

export function RolePicker({
  options = ROLE_LIST.map((role) => ({ value: role.value, label: role.label, blurb: role.blurb })),
  value,
  onChange,
  disabled = false,
  current = null,
  refusalFor = null,
  name = 'role',
}) {
  return (
    <div role="radiogroup" aria-label="Role" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {options.map((option) => {
        const role = ROLE_LIST.find((item) => item.value === option.value)
        if (!role) return null
        const held = rolePermissions(role.value).length
        const selected = value === role.value
        const refusal = refusalFor?.(role.value) ?? null
        const blocked = Boolean(refusal) || disabled
        return (
          <button
            key={role.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={blocked && !selected}
            onClick={() => onChange?.(role.value)}
            className={cn(
              'rounded-xl border px-3.5 py-3 text-left transition-colors',
              selected ? 'border-accent/60 bg-accent/[0.07]' : 'border-edge bg-base/40',
              !selected && !blocked && 'hover:border-teal/50',
              blocked && 'cursor-not-allowed opacity-60',
            )}
          >
            <span className="flex flex-wrap items-center gap-2">
              <RoleBadge role={role.value} />
              <span className="text-[11px] text-mute">
                {held} capabilit{held === 1 ? 'y' : 'ies'}
              </span>
              {current === role.value && <span className="text-[11px] text-accent">· current</span>}
              {refusal && <Lock className="ml-auto h-3 w-3 text-warning" aria-hidden="true" />}
            </span>
            <span className="mt-1.5 block text-xs leading-5 text-mute">{option.blurb ?? role.blurb}</span>
            {refusal && <span className="mt-1 block text-[11px] leading-4 text-warning/90">{refusal}</span>}
          </button>
        )
      })}
    </div>
  )
}
