import { cn } from '@/utils/cn'

// Accessible on/off switch for preference rows. 
export function Toggle({ checked, onChange, label, description, disabled, id }) {
  const control = (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={cn(
        'relative h-6 w-11 shrink-0 rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40',
        checked ? 'border-accent/60 bg-accent/80' : 'border-edge bg-base',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 h-4.5 w-4.5 rounded-full shadow-sm transition-all duration-200',
          checked ? 'left-[24px] bg-[#04231a]' : 'left-0.5 bg-mute/70',
        )}
      />
    </button>
  )

  if (!label) return control

  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{label}</p>
        {description && <p className="mt-0.5 text-xs leading-5 text-mute">{description}</p>}
      </div>
      {control}
    </div>
  )
}
