import { useCallback, useEffect, useState } from 'react'

import {
  createCategory,
  deleteCategory,
  fetchCategories,
  getCategories,
  setCategoryStatus,
  updateCategory,
} from '@/services/categoriesService'


//  Loads the current business's categories and runs its writes.

//  `status` drives the page ('loading' | 'ready' | 'error'), `busy` covers a write
//  in flight so dialogs lock themselves. Because product counts live in the
//  catalog rather than on the category row, every successful write re-reads the
//  rows synchronously — a rename or a reassignment changes several cards at once,
//  and this keeps the cards identical to the Products table.
 
 
export function useCategories() {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    let active = true
    setState({ status: 'loading', data: null, error: null })

    fetchCategories()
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
        ? { ...current, data: { ...current.data, rows: getCategories() } }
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

  const create = useCallback((input) => run(() => createCategory(input)), [run])
  const update = useCallback((id, input) => run(() => updateCategory(id, input)), [run])
  const setStatus = useCallback((id, status) => run(() => setCategoryStatus(id, status)), [run])
  const remove = useCallback(
    (id, options) => run(() => deleteCategory(id, options)),
    [run],
  )

  return { ...state, busy, reload, create, update, setStatus, remove }
}
