// ---------------------------------------------------------------------------
// The smallest possible listener set.
//
// A write path sometimes has to tell interested modules that a record landed —
// notifications mostly — without importing any of them, because a module that
// announces stock movements cannot also be the module that decides what a stock
// movement is worth interrupting somebody for.
//
// The guarantee that matters is in `emit()`: subscribers are told *after* the
// record is written, so a subscriber that throws must never unwind or abort the
// write that informed it. Failures are logged and skipped. `subscribe()` returns
// the matching unsubscribe function.
// ---------------------------------------------------------------------------

export function createEmitter({ label = 'listener' } = {}) {
  const listeners = new Set()

  function subscribe(listener) {
    if (typeof listener !== 'function') return () => {}
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  /** Informs every subscriber. Returns how many were listening. */
  function emit(payload) {
    listeners.forEach((listener) => {
      try {
        listener(payload)
      } catch (error) {
        if (import.meta.env.DEV) {
          console.warn(`[WAREVO] a ${label} subscriber failed, the record stands`, error)
        }
      }
    })
    return listeners.size
  }

  return { subscribe, emit, count: () => listeners.size }
}
