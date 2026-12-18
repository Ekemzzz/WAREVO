// ---------------------------------------------------------------------------
// Reports vocabulary and report maths.
//
// Pure: no React, no service imports, no DOM. Everything the Reports page prints is
// planned here — which periods exist, how a window is chopped into chart buckets,
// how a treemap is laid out, how a table becomes CSV — so the service can stay busy
// adding up real rows and the components stay busy rendering them.
//
// The rule the whole module obeys: a figure is measured or it is missing. Nothing in
// here will substitute a number for one the registers never produced.
// ---------------------------------------------------------------------------

import {
  CALENDAR_RANGES,
  DATE_RANGES,
  DAY_MS,
  chipWindow,
  daySpan,
  isoDay,
  parseDate,
  previousWindow,
  startOfDay,
} from './date'

// ---- Periods -------------------------------------------------------------

/**
 * The periods §11 asks a report to offer. They are chips, not a select: the picker
 * writes the same `{ from, to }` pair a hand-typed range does, so a chip and a custom
 * range can never disagree about which rows are in.
 */
export const REPORT_PERIODS = [
  ...DATE_RANGES.filter((item) => item.value !== '90'),
  ...CALENDAR_RANGES,
]

/** How finely a trend is chopped. 'auto' lets the span of the window decide. */
export const GRANULARITIES = [
  { value: 'auto', label: 'Auto' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
]

/**
 * Name the window the page is holding. The label is read back off the chips rather
 * than stored, so a range typed by hand reports as "Custom range" and a chip that has
 * since drifted (a day has passed) reports as custom too — never as a period it no
 * longer is.
 */
export function resolvePeriod(value = {}, now = new Date()) {
  const window = { from: String(value?.from ?? ''), to: String(value?.to ?? '') }
  const open = Boolean(window.from || window.to)
  const chip = open
    ? REPORT_PERIODS.find((item) => {
        const preset = chipWindow(item, now)
        return preset && preset.from === window.from && preset.to === window.to
      })
    : null

  return {
    key: chip?.value ?? (open ? 'custom' : 'all'),
    label: chip?.label ?? (open ? 'Custom range' : 'All time'),
    window,
    days: open ? daySpan(window, now) : null,
    // An open-ended "all time" is a period of its own, not a range somebody typed.
    custom: open && !chip,
  }
}

/** The equally long window before this one, or null when the span is not measurable. */
export function comparisonWindow(window, now = new Date()) {
  if (!window?.from) return null
  return previousWindow(window, now)
}

// ---- Number helpers ------------------------------------------------------

export const sumBy = (rows, value) =>
  rows.reduce((total, row) => total + (Number(value(row)) || 0), 0)

export const round = (value, digits = 2) => Number((Number(value) || 0).toFixed(digits))

/** Percentage change, or null when there is nothing to compare against. */
export const pctDelta = (current, previous) =>
  previous > 0 ? round(((current - previous) / previous) * 100, 1) : null

/** Share of a whole as a percentage, or null when the whole is zero. */
export const ratio = (part, whole, digits = 1) =>
  whole > 0 ? round((part / whole) * 100, digits) : null

/** Arithmetic mean, or null when there is nothing to average. */
export const mean = (values) => {
  const list = values.filter((value) => Number.isFinite(value))
  if (list.length === 0) return null
  return round(list.reduce((total, value) => total + value, 0) / list.length, 1)
}

// ---- Chart buckets -------------------------------------------------------

const shortDay = (date) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date)
const monthShort = (date) => new Intl.DateTimeFormat('en-US', { month: 'short' }).format(date)

/** A period still running stops at today; the axis never draws an empty tomorrow. */
const windowEnd = (window, now) => {
  const today = startOfDay(now).getTime() + DAY_MS
  if (!window?.to) return today
  const typed = new Date(`${window.to}T00:00:00`).getTime() + DAY_MS
  return Math.min(typed, today)
}

const windowBegin = (window, now) => {
  if (!window?.from) return startOfDay(now).getTime()
  return new Date(`${window.from}T00:00:00`).getTime()
}

/** Auto: a short window earns a day per bar, a long one earns fewer, wider marks. */
export function pickGranularity(days) {
  if (!Number.isFinite(days)) return 'monthly'
  if (days <= 45) return 'daily'
  if (days <= 140) return 'weekly'
  return 'monthly'
}

/**
 * The x-axis for a window. Buckets are contiguous and clamped to the window, so adding
 * up every bucket reproduces the headline figures instead of drifting away from them —
 * the reason a report cannot simply reuse the dashboard's day-count planner, which has
 * no way to say "the 3rd to the 17th of last month".
 */
export function buildBuckets(window = {}, granularity = 'auto', now = new Date()) {
  const since = windowBegin(window, now)
  const until = windowEnd(window, now)
  const span = Math.max(1, Math.round((until - since) / DAY_MS))
  const mode = granularity === 'auto' ? pickGranularity(span) : granularity
  const lastYear = new Date(until - DAY_MS).getFullYear()
  const buckets = []

  if (mode === 'daily') {
    for (let start = since; start < until && buckets.length < 400; start += DAY_MS) {
      buckets.push({
        key: isoDay(new Date(start)),
        label: shortDay(new Date(start)),
        since: start,
        until: Math.min(start + DAY_MS, until),
      })
    }
    return { granularity: 'daily', span, buckets }
  }

  if (mode === 'weekly') {
    for (let start = since; start < until; start += 7 * DAY_MS) {
      const end = Math.min(start + 7 * DAY_MS, until)
      buckets.push({
        key: isoDay(new Date(start)),
        label: shortDay(new Date(start)),
        since: start,
        until: end,
      })
    }
    return { granularity: 'weekly', span, buckets }
  }

  const cursor = new Date(since)
  cursor.setDate(1)
  cursor.setHours(0, 0, 0, 0)
  while (cursor.getTime() < until && buckets.length < 60) {
    const nextMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
    buckets.push({
      // The year only shows where the axis has crossed into an earlier one.
      key: `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`,
      label:
        cursor.getFullYear() === lastYear
          ? monthShort(cursor)
          : `${monthShort(cursor)} ’${String(cursor.getFullYear()).slice(2)}`,
      since: Math.max(cursor.getTime(), since),
      until: Math.min(nextMonth.getTime(), until),
    })
    cursor.setMonth(cursor.getMonth() + 1)
  }

  return { granularity: 'monthly', span, buckets }
}

/** Stamp a row onto the axis, or null when the row carries no usable date. */
export function rowTime(value, now = new Date()) {
  return parseDate(value, now)?.getTime() ?? null
}

/** Group rows onto pre-built buckets and reduce each group into chart fields. */
export function bucketize(rows, key, buckets, reducer, now = new Date()) {
  const dated = rows
    .map((row) => ({ row, time: rowTime(row[key] ?? row.addedDate ?? row.modifiedDate, now) }))
    .filter((entry) => entry.time)

  return buckets.map((bucket) => {
    const mine = dated.filter(
      (entry) => entry.time >= bucket.since && entry.time < bucket.until,
    )
    return { key: bucket.key, label: bucket.label, ...reducer(mine.map((entry) => entry.row)) }
  })
}

// ---- Treemap -------------------------------------------------------------

/**
 * Squarified treemap layout: nodes come in with a `value`, rects go out in percentages
 * of the box, so the block scales with its container instead of being measured first.
 * Written by hand rather than pulled from a chart library because the box is HTML —
 * labels need to wrap, and a canvas-sized layout cannot say so.
 */
export function treemap(nodes = [], { width = 100, height = 100 } = {}) {
  const total = nodes.reduce((sum, node) => sum + Math.max(0, Number(node.value) || 0), 0)
  if (total <= 0) return []

  const scale = (width * height) / total
  const queue = nodes
    .filter((node) => (Number(node.value) || 0) > 0)
    .sort((a, b) => b.value - a.value)
    .map((node) => ({ ...node, area: node.value * scale }))

  const worst = (areas, side) => {
    if (areas.length === 0 || side <= 0) return Infinity
    const sum = areas.reduce((total, area) => total + area, 0)
    const max = Math.max(...areas)
    const min = Math.min(...areas)
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min))
  }

  const rects = []
  let x = 0
  let y = 0
  let w = width
  let h = height
  let row = []

  const flush = (strip) => {
    const sum = strip.reduce((total, node) => total + node.area, 0)
    if (w <= h) {
      const band = sum / w
      let cursor = x
      strip.forEach((node) => {
        const nodeWidth = node.area / band
        rects.push({ ...node, x: cursor, y, w: nodeWidth, h: band })
        cursor += nodeWidth
      })
      y += band
      h -= band
    } else {
      const band = sum / h
      let cursor = y
      strip.forEach((node) => {
        const nodeHeight = node.area / band
        rects.push({ ...node, x, y: cursor, w: band, h: nodeHeight })
        cursor += nodeHeight
      })
      x += band
      w -= band
    }
    row = []
  }

  queue.forEach((node) => {
    const side = Math.min(w, h)
    const alone = row.map((item) => item.area)
    if (alone.length && worst([...alone, node.area], side) > worst(alone, side)) flush(row)
    row.push(node)
  })
  if (row.length) flush(row)

  return rects.map((rect) => ({
    ...rect,
    xp: round((rect.x / width) * 100, 4),
    yp: round((rect.y / height) * 100, 4),
    wp: round((rect.w / width) * 100, 4),
    hp: round((rect.h / height) * 100, 4),
    share: round((rect.value / total) * 100, 1),
  }))
}

// ---- Export --------------------------------------------------------------

/** One CSV cell. Everything is written as text so a spreadsheet cannot reinterpret it. */
export function csvCell(value) {
  if (value == null) return ''
  const text = String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** Rows of cells → CSV text, CRLF-terminated the way spreadsheet imports expect. */
export function toCsv(rows = []) {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
}

/** A filename that says which business, which report and which day it was pulled. */
export function reportFileName({ business, now = new Date(), extension = 'csv' } = {}) {
  const owner = String(business ?? 'warevo')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `warevo-reports-${owner || 'warevo'}-${isoDay(now)}.${extension}`
}

// ---- Presentation vocabulary --------------------------------------------

/**
 * Where a rate sits, using the reference dashboard's red / amber / teal bands. `invert`
 * is for measures where a high number is bad, so a stock-out rate of 40% reads danger
 * rather than success.
 */
export function toneForRate(value, { invert = false, warn = 50, good = 80 } = {}) {
  if (value == null) return 'neutral'
  const score = invert ? 100 - value : value
  if (score >= good) return 'success'
  if (score >= warn) return 'warning'
  return 'danger'
}

/** The words a report prints instead of a number it was never given. */
export const NOT_MEASURED = 'Not measured'
