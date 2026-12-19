import { useCallback, useEffect, useState } from 'react'

import {
  createProduct,
  deleteProducts,
  deriveLedger,
  fetchProducts,
  getCatalog,
  updateProduct,
} from '@/services/productsService'


//  Loads the product catalog and runs its writes.
 
//  `status` drives the page: 'loading' shows the skeleton, 'error' shows a retry
//  state, 'ready' renders the table. `busy` covers a create/update/delete in
//  flight so dialogs can disable themselves. The mutators resolve with the stored
//  row and patch local state themselves — they re-throw on failure (including a
//  validation error carrying `fields`) so the page owns the messaging.
 
export function useProducts() {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    let active = true
    setState({ status: 'loading', data: null, error: null })

    fetchProducts()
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

  const patchRows = useCallback((updater) => {
    setState((current) =>
      current.data ? { ...current, data: { ...current.data, rows: updater(current.data.rows) } } : current,
    )
  }, [])

  // Adding or deleting a SKU writes a ledger entry too (opening balance, write-off),
  // so the per-SKU history in the detail sheet is re-read rather than left stale.
  const patchLedger = useCallback(() => {
    setState((current) =>
      current.data ? { ...current, data: { ...current.data, ledger: deriveLedger(4) } } : current,
    )
  }, [])

  const create = useCallback(
    async (input) => {
      setBusy(true)
      try {
        const row = await createProduct(input)
        patchRows((rows) => [row, ...rows])
        patchLedger()
        return row
      } finally {
        setBusy(false)
      }
    },
    [patchRows, patchLedger],
  )

  const update = useCallback(
    async (id, input) => {
      setBusy(true)
      try {
        const row = await updateProduct(id, input)
        patchRows((rows) => rows.map((item) => (item.id === id ? row : item)))
        return row
      } finally {
        setBusy(false)
      }
    },
    [patchRows],
  )

  const remove = useCallback(
    async (ids) => {
      setBusy(true)
      try {
        const result = await deleteProducts(ids)
        // A batch can be refused one SKU at a time — a write-off the ledger
        // rejected leaves that row on the table — so the screen takes the catalog
        // the service is actually holding rather than assuming all of them went.
        patchRows(() => getCatalog())
        patchLedger()
        return result
      } finally {
        setBusy(false)
      }
    },
    [patchRows, patchLedger],
  )

  return { ...state, busy, reload, create, update, remove }
}
