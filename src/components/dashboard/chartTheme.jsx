// Shared Recharts chrome so every dashboard and report chart is dressed the same.
// Hex values mirror the @theme tokens in src/index.css (Recharts needs literals).

export const tooltipStyle = {
  backgroundColor: '#19323d',
  border: '1px solid #29414b',
  borderRadius: 8,
  color: '#f1f5f9',
  fontSize: 12,
}

export const axisTick = { fill: '#94a3b8', fontSize: 11 }

export const gridStroke = '#29414b'

export const chartColors = {
  primary: '#10b981',
  secondary: '#14b8a6',
  tertiary: '#2dd4bf',
  info: '#38bdf8',
  warn: '#facc15',
  danger: '#f43f5e',
}

export const BAR_COLORS = ['#10b981', '#14b8a6', '#2dd4bf', '#38bdf8', '#6ee7b7', '#0f766e']

export function ChartLegend({ items }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-mute">
      {items.map((item) => (
        <span key={item.label} className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
          {item.label}
        </span>
      ))}
    </div>
  )
}
