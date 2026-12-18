import {
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  SlidersHorizontal,
  TriangleAlert,
  Undo2,
} from 'lucide-react'

import { cn } from '@/utils/cn'
import { MOVEMENT_TYPES, isTransfer } from '@/utils/movements'
import { formatDate, formatNumber } from '@/utils/format'

//  How each ledger type looks. The arithmetic — what a type does to a balance,
//  lives in src/utils/movements.js, so a component never has to guess a sign.
 
export const movementMeta = {
  in: { icon: ArrowDownLeft, pill: 'bg-accent/10 text-accent', text: 'text-accent' },
  out: { icon: ArrowUpRight, pill: 'bg-danger/10 text-danger', text: 'text-danger' },
  adjust: { icon: SlidersHorizontal, pill: 'bg-warning/10 text-warning', text: 'text-warning' },
  damage: { icon: TriangleAlert, pill: 'bg-danger/15 text-danger', text: 'text-danger' },
  return: { icon: Undo2, pill: 'bg-success/10 text-success', text: 'text-success' },
  transfer: { icon: ArrowRightLeft, pill: 'bg-teal/10 text-teal-soft', text: 'text-teal-soft' },
}

const fallback = movementMeta.adjust

export function movementIcon(type) {
  return (movementMeta[type] ?? fallback).icon
}

/** 'Main Warehouse → Location A' for a transfer, the bin label otherwise. */
export function movementLocationLabel(row) {
  if (!row) return '—'
  if (isTransfer(row.type)) {
    if (row.fromLocation || row.toLocation) return `${row.fromLocation ?? '?'} → ${row.toLocation ?? '?'}`
    return row.location || '—'
  }
  return row.location || row.fromLocation || '—'
}

export function movementDate(row, fallbackLabel = '—') {
  if (!row?.at) return fallbackLabel
  return formatDate(row.at, { dateStyle: 'medium' })
}

export function movementTime(row, fallbackLabel = '—') {
  if (!row?.at) return fallbackLabel
  return formatDate(row.at, { timeStyle: 'short' })
}

// Signed pill with the type's icon: what this entry did to the on-hand figure. 
export function MovementTypeBadge({ type, className }) {
  const spec = MOVEMENT_TYPES[type]
  const meta = movementMeta[type] ?? fallback
  const Icon = meta.icon
  if (!spec) return null
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium',
        meta.pill,
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {spec.label}
    </span>
  )
}


//  The quantity cell. A transfer moves units between locations rather than
//  adding or removing them, so it is deliberately not signed.
 
export function MovementQuantity({ row, className }) {
  if (isTransfer(row.type)) {
    return (
      <span
        className={cn('inline-flex items-center justify-end gap-1 font-semibold text-teal-soft', className)}
        title="Units moved between locations"
      >
        <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
        {formatNumber(row.quantity)}
      </span>
    )
  }
  const rising = Number(row.delta) > 0
  return (
    <span
      className={cn(
        'inline-flex items-center justify-end gap-1 font-semibold',
        rising ? 'text-success' : 'text-danger',
        className,
      )}
    >
      {rising ? '+' : '−'}
      {formatNumber(Math.abs(Number(row.delta) || 0))}
    </span>
  )
}

export function BalanceShift({ row, className }) {
  const { previousQuantity, newQuantity } = row
  if (newQuantity == null) return <span className={cn('text-mute', className)}>—</span>
  if (previousQuantity == null)
    return (
      <span className={cn('text-ink/80', className)} title="This entry predates the balance trail">
        → {formatNumber(newQuantity)}
      </span>
    )
  const same = previousQuantity === newQuantity
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap', className)}>
      <span className={same ? 'text-mute/70' : 'text-mute'}>{formatNumber(previousQuantity)}</span>
      <span className="text-mute/50" aria-hidden="true">
        {same ? '=' : '→'}
      </span>
      <span className={same ? 'text-ink/70' : cn('font-semibold', (movementMeta[row.type] ?? fallback).text)}>
        {formatNumber(newQuantity)}
      </span>
    </span>
  )
}
