import { useCallback, useEffect, useState } from 'react'

import {
  createSale,
  fetchSales,
  recordPayment,
  refundSale,
} from '@/services/salesService'


//  Loads the register and runs the counter's writes.

//  `status` drives the page: 'loading' shows the skeleton, 'error' shows a retry
//  state, 'ready' renders the history. `busy` covers a write in flight so the form
//  can lock itself. The mutators resolve with what was written and patch local state
//  themselves, they re-throw on failure (including a `SaleValidationError` carrying
//  `fields`) so the page owns the messaging.
 
//  A sale is the one write here that reaches outside the register: it dispatches
//  stock, so `create` and `refund` take the product rows the ledger returned and
//  refresh the picker with them. That way the on-hand figures beside the table and
//  the quantities offered in the next order are the same numbers, without a second
//  query. Collecting money moves nothing on the shelf, so `pay` only rewrites the
//  invoice it touched.
 
export function useSales() {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    let active = true
    setState({ status: 'loading', data: null, error: null })

    fetchSales()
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

  /** Puts a written invoice at the front of the register, newest first. */
  const fileRow = useCallback(
    (sale) => {
      patch((data) => ({
        ...data,
        rows: [sale, ...data.rows.filter((row) => row.id !== sale.id)],
      }))
    },
    [patch],
  )

  // Moves the shelves the order just took from, and remembers who it sold to. 
  const applyWritten = useCallback(
    ({ sale, products = [], nextInvoice } = {}) => {
      patch((data) => {
        const byId = new Map((products ?? []).filter(Boolean).map((row) => [row.id, row]))
        return {
          ...data,
          rows: [sale, ...data.rows.filter((row) => row.id !== sale.id)],
          products: byId.size
            ? data.products.map((row) => byId.get(row.id) ?? row)
            : data.products,
          facets: data.facets.customers.includes(sale.customer)
            ? data.facets
            : { ...data.facets, customers: [...data.facets.customers, sale.customer].sort() },
          // The register hands out the next number itself, so the form is never left
          // offering an invoice that has already been used.
          nextInvoice: nextInvoice ?? data.nextInvoice,
        }
      })
    },
    [patch],
  )

  const create = useCallback(
    async (input) => {
      setBusy(true)
      try {
        const result = await createSale(input)
        applyWritten(result)
        return result
      } finally {
        setBusy(false)
      }
    },
    [applyWritten],
  )

  const pay = useCallback(
    async (id, input) => {
      setBusy(true)
      try {
        const sale = await recordPayment(id, input)
        fileRow(sale)
        return sale
      } finally {
        setBusy(false)
      }
    },
    [fileRow],
  )

  const refund = useCallback(
    async (id, input) => {
      setBusy(true)
      try {
        const result = await refundSale(id, input)
        patch((data) => {
          const byId = new Map((result.products ?? []).filter(Boolean).map((row) => [row.id, row]))
          return {
            ...data,
            rows: data.rows.map((row) => (row.id === result.sale.id ? result.sale : row)),
            products: byId.size
              ? data.products.map((row) => byId.get(row.id) ?? row)
              : data.products,
          }
        })
        return result
      } finally {
        setBusy(false)
      }
    },
    [patch],
  )

  return { ...state, busy, reload, create, pay, refund }
}
