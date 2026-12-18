import { useCallback, useEffect, useState } from 'react'

import {
  fetchMovements,
  recordMovement,
  reverseMovement,
} from '@/services/movementsService'

// Loads the stock ledger and posts to it.

 
export function useMovements() {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    let active = true
    setState({ status: 'loading', data: null, error: null })

    fetchMovements()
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

  // A posted movement changes a balance, so the product rows it touched refresh. 
  const patchRows = useCallback((updater) => {
    setState((current) =>
      current.data ? { ...current, data: updater(current.data) } : current,
    )
  }, [])

  const applyWritten = useCallback(
    ({ movement, product }) => {
      patchRows((data) => ({
        ...data,
        rows: [movement, ...data.rows],
        products: product
          ? data.products.map((row) => (row.id === product.id ? product : row))
          : data.products,
        productById: product ? { ...data.productById, [product.id]: product } : data.productById,
        facets: {
          ...data.facets,
          users: [...new Set([...data.facets.users, movement.user])].sort(),
          locations: [...new Set([...data.facets.locations, ...(movement.locations ?? [])])].sort(),
        },
      }))
    },
    [patchRows],
  )

  const record = useCallback(
    async (input) => {
      setBusy(true)
      try {
        const result = await recordMovement(input)
        applyWritten(result)
        return result
      } finally {
        setBusy(false)
      }
    },
    [applyWritten],
  )

  const reverse = useCallback(
    async (id, options) => {
      setBusy(true)
      try {
        const movement = await reverseMovement(id, options)
        // A reversal moves a balance too, and the product's location may have
        // changed, so re-read rather than guess the new figures.
        const data = await fetchMovements()
        patchRows(() => data)
        return movement
      } finally {
        setBusy(false)
      }
    },
    [patchRows],
  )

  return { ...state, busy, reload, record, reverse }
}
