import { DATE_RANGES, chipWindow, isoDay } from '@/utils/date'
import { Input } from './Input'
import { cn } from '@/utils/cn'

const cap = (value) => String(value).charAt(0).toUpperCase() + String(value).slice(1)

/** The window a quick chip stands for, so a chip can light up when it matches. */
function matchesPreset(option, range) {
  const preset = chipWindow(option)
  return preset.from === range.from && preset.to === range.to
}

/**
 * Date-window picker for a report or list toolbar: preset chips and a hand-picked from/to
 * pair writing into the same `{ from, to }` of 'YYYY-MM-DD' strings.
 *
 * Every record page filters by a period, so the control lives here rather than in one
 * page's markup — a chip and a typed range resolve through the same `withinWindow` helper
 * in utils/date, which means the highlighted chip and the rows under the table cannot
 * drift apart. `ranges` may mix day-count presets with calendar periods (`CALENDAR_RANGES`);
 * both come out as the same shape. An empty window means "no date filter".
 *
 * The group grows into whatever the toolbar leaves over and the chips share that between
 * them, so a wide screen spreads the window out instead of bunching it at one end.
 */
export function DateRangeFilter({
  value = { from: '', to: '' },
  onChange,
  ranges = DATE_RANGES,
  label = 'records',
  className,
}) {
  const today = isoDay(new Date())
  const set = (patch) => onChange({ ...value, ...patch })

  return (
    <div className={cn('flex grow flex-wrap items-center gap-2', className)}>
      {ranges.map((option) => {
        const active = matchesPreset(option, value)
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => set(active ? { from: '', to: '' } : chipWindow(option))}
            title={`Show ${label} for ${option.label.toLowerCase()}`}
            className={cn(
              'grow basis-auto whitespace-nowrap rounded-full border px-2.5 py-1 text-center text-xs transition-colors',
              active
                ? 'border-teal/60 bg-teal/10 font-medium text-teal-soft'
                : 'border-edge bg-base/40 text-mute hover:border-teal/40 hover:text-ink',
            )}
          >
            {option.label}
          </button>
        )
      })}

      <Input
        type="date"
        aria-label={`${cap(label)} from date`}
        value={value.from}
        max={value.to || today}
        onChange={(event) => set({ from: event.target.value })}
        className="w-40"
      />
      <span className="text-xs text-mute/60">to</span>
      <Input
        type="date"
        aria-label={`${cap(label)} to date`}
        value={value.to}
        min={value.from || undefined}
        max={today}
        onChange={(event) => set({ to: event.target.value })}
        className="w-40"
      />

      {(value.from || value.to) && (
        <button
          type="button"
          onClick={() => set({ from: '', to: '' })}
          className="rounded-full border border-edge bg-base/40 px-2.5 py-1 text-xs text-mute transition-colors hover:border-danger/50 hover:text-danger"
        >
          Clear dates
        </button>
      )}
    </div>
  )
}

// Cards that report a window always say which one; this is the label it prints. 
export function windowLabel(value, now = new Date()) {
  if (!value?.from && !value?.to) return 'all time'
  const day = (iso) =>
    new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(new Date(`${iso}T00:00:00`))
  return `${value.from ? day(value.from) : 'the beginning'} to ${
    value.to ? day(value.to) : day(isoDay(now))
  }`
}
