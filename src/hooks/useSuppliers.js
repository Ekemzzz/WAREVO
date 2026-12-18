import { useCallback, useEffect, useState } from 'react'

import {
  createSupplier,
  deleteSupplier,
  fetchSuppliers,
  getSuppliers,
  setSupplierStatus,
  updateSupplier,
} from '@/services/suppliersService'


//  Loads the current business's supplier directory and runs its writes.

//  `status` drives the page ('loading' | 'ready' | 'error'), `busy` covers a write in
//  flight so the dialogs lock themselves. Every figure the table shows is measured off
//  the purchase register rather than stored on the row, so a successful write re-reads
//  the rows synchronously: renaming a supplier re-files their orders, which moves the
//  order counts on two rows at once, and this keeps the table identical to the
//  Purchases page behind it.

//  Mutators resolve with the service result and re-throw on failure — including a
//   `SupplierValidationError` carrying `fields`, or a `SupplierInUseError` carrying the
//  order count — so the page owns the messaging.
 
export function useSuppliers() {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    let active = true
    setState({ status: 'loading', data: null, error: null })

    fetchSuppliers()
      .then((data) => active && setState({ status: 'ready', data, error: null }))
      .catch((error) => active && setState({ status: 'error', data: null, error }))

    return () => {
      active = false
    }
  }, [])

  useEffect(() => load(), [load])

  const reload = useCallback(() => {
    load()
  }, [load])

  const sync = useCallback(() => {
    setState((current) =>
      current.data
        ? { ...current, data: { ...current.data, rows: getSuppliers() } }
        : current,
    )
  }, [])

  const run = useCallback(
    async (produce) => {
      setBusy(true)
      try {
        const result = await produce()
        sync()
        return result
      } finally {
        setBusy(false)
      }
    },
    [sync],
  )

  const create = useCallback((input) => run(() => createSupplier(input)), [run])
  const update = useCallback((id, input) => run(() => updateSupplier(id, input)), [run])
  const setStatus = useCallback((id, status) => run(() => setSupplierStatus(id, status)), [run])
  const remove = useCallback((id, options) => run(() => deleteSupplier(id, options)), [run])

  return { ...state, busy, reload, create, update, setStatus, remove }
}
