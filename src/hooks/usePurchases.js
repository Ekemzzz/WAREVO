import { useCallback, useEffect, useState } from 'react'

import {
  cancelPurchase,
  createPurchase,
  fetchPurchases,
  placePurchase,
  receivePurchase,
  recordPayment,
  updatePurchase,
} from '@/services/purchasesService'


//  Loads the purchase register and runs the buyer's writes.
 
//  `status` drives the page ('loading' skeleton, 'error' retry state, 'ready' history),
//  `busy` covers one write in flight so a dialog can lock itself. The mutators resolve with
//  what was written and patch local state themselves; they re-throw on failure — including a
//  `PurchaseValidationError` carrying `fields` — so the page owns the messaging and the
//  underlined inputs.

//  Only one of these writes reaches outside the register: `receive` puts stock on the shelf
//  through productsService, so it takes back the product rows the ledger moved and refreshes
//  the picker with them. The on-hand figures beside the table and the quantities offered on
//  the next order line are then the same numbers, without a second query. Placing, editing,
//  paying and cancelling touch the order row only — none of them moves a quantity, which is
//  the whole point of separating the document from the delivery.
 
export function usePurchases() {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    let active = true
    setState({ status: 'loading', data: null, error: null })

    fetchPurchases()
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

  const patch = useCallback((updater) => {
    setState((current) =>
      current.data ? { ...current, data: updater(current.data) } : current,
    )
  }, [])

  /** Shelf figures the ledger just moved, applied to the picker's rows. */
  const withProducts = (data, products) => {
    const byId = new Map((products ?? []).filter(Boolean).map((row) => [row.id, row]))
    return byId.size
      ? { ...data, products: data.products.map((row) => byId.get(row.id) ?? row) }
      : data
  }

  /** Puts a written order at the front of the register, newest first. */
  const fileRow = useCallback(
    (row) => {
      patch((data) => {
        const next = {
          ...data,
          rows: [row, ...data.rows.filter((item) => item.id !== row.id)],
          facets: data.facets.suppliers.includes(row.supplier)
            ? data.facets
            : {
                ...data.facets,
                suppliers: [...data.facets.suppliers, row.supplier].sort(),
              },
        }
        return next
      })
    },
    [patch],
  )

  // Replaces a row where it stands — the order was already on the register. 
  const spliceRow = useCallback(
    (row) => {
      patch((data) => ({
        ...data,
        rows: data.rows.map((item) => (item.id === row.id ? row : item)),
      }))
    },
    [patch],
  )

  const create = useCallback(
    async (input) => {
      setBusy(true)
      try {
        const result = await createPurchase(input)
        patch((data) => ({
          ...withProducts(data, result.products),
          rows: [result.purchase, ...data.rows.filter((row) => row.id !== result.purchase.id)],
          facets: data.facets.suppliers.includes(result.purchase.supplier)
            ? data.facets
            : {
                ...data.facets,
                suppliers: [...data.facets.suppliers, result.purchase.supplier].sort(),
              },
          // The register hands out the next PO number itself, so the form is never left
          // offering a number that has already been used.
          nextPo: result.nextPo,
        }))
        return result
      } finally {
        setBusy(false)
      }
    },
    [patch],
  )

  const edit = useCallback(
    async (id, input) => {
      setBusy(true)
      try {
        const purchase = await updatePurchase(id, input)
        spliceRow(purchase)
        return purchase
      } finally {
        setBusy(false)
      }
    },
    [spliceRow],
  )

  /** Placing re-dates the order to today, so the row moves to the front of the register. */
  const place = useCallback(
    async (id) => {
      setBusy(true)
      try {
        const purchase = await placePurchase(id)
        fileRow(purchase)
        return purchase
      } finally {
        setBusy(false)
      }
    },
    [fileRow],
  )

  const receive = useCallback(
    async (id, input) => {
      setBusy(true)
      try {
        const result = await receivePurchase(id, input)
        patch((data) => ({
          ...withProducts(data, result.products),
          rows: data.rows.map((row) => (row.id === result.purchase.id ? result.purchase : row)),
        }))
        return result
      } finally {
        setBusy(false)
      }
    },
    [patch],
  )

  const pay = useCallback(
    async (id, input) => {
      setBusy(true)
      try {
        const purchase = await recordPayment(id, input)
        spliceRow(purchase)
        return purchase
      } finally {
        setBusy(false)
      }
    },
    [spliceRow],
  )

  const cancel = useCallback(
    async (id, input) => {
      setBusy(true)
      try {
        const result = await cancelPurchase(id, input)
        spliceRow(result.purchase)
        return result
      } finally {
        setBusy(false)
      }
    },
    [spliceRow],
  )

  return { ...state, busy, reload, create, edit, place, receive, pay, cancel }
}
