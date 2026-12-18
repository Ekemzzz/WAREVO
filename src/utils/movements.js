// ---------------------------------------------------------------------------
// Stock movement vocabulary and arithmetic.
//
// Pure helpers only: no records, no React. The services (which apply the
// numbers) and the components (which label them) both read from here, so a
// movement type means the same thing everywhere and neither direction of the
// dependency has to import the other.
//
// Nothing here formats for display — icons and colours live with the components
// in src/components/movements.
// ---------------------------------------------------------------------------

/**
 * `effect` is what one unit of this movement does to the on-hand figure:
 *   1  units arrive   -1  units leave   0  the total is untouched
 * `signed` means the counter chooses up or down (a cycle count can move either
 * way), `moves` means the units change location rather than condition, and
 * `prefix` starts the audit reference the ledger stamps when none is given.
 */
export const MOVEMENT_TYPES = {
  in: { value: 'in', label: 'Stock In', effect: 1, prefix: 'RC' },
  out: { value: 'out', label: 'Stock Out', effect: -1, prefix: 'ISS' },
  adjust: { value: 'adjust', label: 'Stock Adjustment', effect: 0, signed: true, prefix: 'ADJ' },
  damage: { value: 'damage', label: 'Damaged Stock', effect: -1, prefix: 'DMG' },
  return: { value: 'return', label: 'Returned Stock', effect: 1, prefix: 'RET' },
  transfer: { value: 'transfer', label: 'Stock Transfer', effect: 0, moves: true, prefix: 'TR' },
}

export const MOVEMENT_TYPE_LIST = Object.values(MOVEMENT_TYPES)

/** The two ways an adjustment can go. Anything else derives its own direction. */
export const DIRECTION_UP = 'up'
export const DIRECTION_DOWN = 'down'

/**
 * What a movement does to the opposite side of the ledger. Used when a posted
 * entry is reversed: the correction is a new row, never an edit of the original.
 */
const REVERSALS = {
  in: { type: 'out' },
  out: { type: 'in' },
  damage: { type: 'return' },
  return: { type: 'out' },
  adjust: { flip: true },
  transfer: { swap: true },
}

export function isKnownType(type) {
  return Object.prototype.hasOwnProperty.call(MOVEMENT_TYPES, type ?? '')
}

export function typeLabel(type) {
  return MOVEMENT_TYPES[type]?.label ?? 'Movement'
}

export function isTransfer(type) {
  return Boolean(MOVEMENT_TYPES[type]?.moves)
}

/** Does this type take its sign from the counter (`adjust`) or from itself? */
export function isSignedType(type) {
  return Boolean(MOVEMENT_TYPES[type]?.signed)
}

/** `quantity` is always stored as a magnitude; the delta carries the sign. */
export function movementDelta(type, quantity, direction = null) {
  const spec = MOVEMENT_TYPES[type]
  if (!spec) return 0
  const magnitude = Math.abs(Math.trunc(Number(quantity) || 0))
  if (spec.signed) return (direction === DIRECTION_DOWN ? -1 : 1) * magnitude
  return spec.effect * magnitude
}

/**
 * The pair the ledger records. `current` is the on-hand figure before the
 * movement, so a form can show "38 → 45" before anything is posted and the
 * service can post the same numbers it previewed.
 */
export function projectStockChange({ type, quantity, direction = null, current = 0 } = {}) {
  const previousQuantity = Math.max(0, Math.trunc(Number(current) || 0))
  const delta = movementDelta(type, quantity, direction)
  return {
    delta,
    previousQuantity,
    newQuantity: previousQuantity + delta,
    // A decrease larger than the stock on hand would drive the balance below
    // zero, which the table constraint (and this guard) refuses.
    breachesFloor: previousQuantity + delta < 0,
  }
}

/** Direction the units took for a stored movement, for labels and reversals. */
export function movementDirection({ type, delta = 0 } = {}) {
  if (isTransfer(type)) return 'neutral'
  if (isSignedType(type)) return delta < 0 ? DIRECTION_DOWN : DIRECTION_UP
  return (MOVEMENT_TYPES[type]?.effect ?? 0) < 0 || delta < 0 ? DIRECTION_DOWN : DIRECTION_UP
}

/**
 * The entry that cancels `row` out. Returns the type and direction to post, or
 * null for a type that cannot be reversed (which the UI should not offer).
 */
export function reversalOf(row) {
  if (!row || !isKnownType(row.type)) return null
  const rule = REVERSALS[row.type]
  if (rule.flip) {
    const wentDown = Number(row.delta) < 0
    return { type: 'adjust', direction: wentDown ? DIRECTION_UP : DIRECTION_DOWN }
  }
  if (rule.swap) return { type: 'transfer', direction: 'neutral', swapLocations: true }
  // The opposite type decides its own direction, so nothing is invented here.
  return { type: rule.type, direction: movementDirection({ type: rule.type }) }
}

/**
 * 'Location A-2' is bin 2 of Location A. The names come from the warehouse list
 * `movementsService.getLocationOptions()` reads — no register lets a business add
 * one yet — and the catalog stores a bin-level label, so comparisons happen on the
 * family name.
 */
export function locationOf(label) {
  const text = String(label ?? '').trim()
  return text.replace(/\s*[-–]\s*\d+$/, '') || text
}

/** 'Main Warehouse → Location A' splits into the pair a transfer stores. */
export function splitLocationPair(label) {
  const parts = String(label ?? '')
    .split(/[→>]/)
    .map((part) => locationOf(part))
    .filter(Boolean)
  if (parts.length >= 2) return { from: parts[0], to: parts[parts.length - 1] }
  const only = locationOf(label)
  return { from: only, to: only }
}
