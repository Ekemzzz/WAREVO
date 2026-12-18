import { ShieldCheck } from 'lucide-react'

export function DisclosureList({ items, title = 'What this screen does and does not promise' }) {
  const lines = (items ?? []).filter(Boolean)
  if (!lines.length) return null
  return (
    <div className="rounded-xl border border-edge bg-base/50 p-4">
      <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-mute/80">
        <ShieldCheck className="h-3.5 w-3.5 text-teal" aria-hidden="true" />
        {title}
      </p>
      <ul className="mt-2.5 space-y-2">
        {lines.map((line) => (
          <li key={line} className="flex gap-2 text-xs leading-5 text-mute">
            <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-mute/60" aria-hidden="true" />
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
