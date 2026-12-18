import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CornerDownLeft, ReceiptText, ArrowLeftRight, Search, ShoppingCart, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { SearchInput, Thumb, Avatar } from '@/components/common'
import { navigation } from '@/config/navigation'
import { categories, products } from '@/data/mockData'
import { getLedger } from '@/services/productsService'
import { getPurchases } from '@/services/purchasesService'
import { getSales } from '@/services/salesService'
import { getSuppliers } from '@/services/suppliersService'
import { statusLabelPo } from '@/utils/purchases'
import { statusLabel } from '@/utils/sales'
import { placeLabel, statusLabelSp } from '@/utils/suppliers'
import { typeLabel } from '@/utils/movements'
import { formatCurrency } from '@/utils/format'
import { useClickOutside } from '@/hooks/useClickOutside'
import { useDebounce } from '@/hooks/useDebounce'
import { cn } from '@/utils/cn'

const iconTile = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg'

// Groups the shell searches. `limit` keeps the panel scannable. 
const sources = [
  {
    key: 'pages',
    label: 'Pages',
    limit: 4,
    items: () =>
      navigation.map((item) => ({
        id: `page-${item.to}`,
        title: item.label,
        meta: item.to,
        to: item.to,
        icon: item.icon,
      })),
  },
  {
    key: 'products',
    label: 'Products',
    limit: 5,
    items: () =>
      products.map((product) => ({
        id: `product-${product.id}`,
        title: product.name,
        meta: `${product.sku} · ${product.category}`,
        thumb: { name: product.name, category: product.category },
        to: `/products?q=${encodeURIComponent(product.name)}`,
      })),
  },
  {
    key: 'categories',
    label: 'Categories',
    limit: 3,
    items: () =>
      categories.map((category) => ({
        id: `category-${category.id}`,
        title: category.name,
        meta: `${category.products} products`,
        thumb: { name: category.name, category: category.name },
        to: `/products?q=${encodeURIComponent(category.name)}`,
      })),
  },
  {
    key: 'suppliers',
    label: 'Suppliers',
    limit: 3,
    // The live directory rather than the demo list: only this business's suppliers are
    // searchable, and the figure quoted is counted from the purchase register. Reading
    // the service here also registers the supplier source the register picks from, so
    // searching before visiting Suppliers cannot leave a purchase order picker stale.
    items: () =>
      getSuppliers().map((supplier) => ({
        id: `supplier-${supplier.id}`,
        title: supplier.name,
        meta: `${placeLabel(supplier)} · ${supplier.orders} order${supplier.orders === 1 ? '' : 's'}${
          supplier.status === 'active' ? '' : ` · ${statusLabelSp(supplier.status).toLowerCase()}`
        }`,
        person: supplier.name,
        to: `/suppliers?supplier=${encodeURIComponent(supplier.name)}`,
      })),
  },
  {
    key: 'sales',
    label: 'Sales',
    limit: 3,
    // The live register, so an invoice filed a moment ago is searchable and jumps to
    // its row on the Sales page.
    items: () =>
      getSales().map((order) => ({
        id: `sale-${order.id}`,
        title: order.invoice,
        meta: `${order.customer} · ${statusLabel(order.status)} · ${formatCurrency(order.total)}`,
        icon: 'receipt',
        to: `/sales?q=${encodeURIComponent(order.invoice)}`,
      })),
  },
  {
    key: 'purchases',
    label: 'Purchases',
    limit: 3,
    // The live register, so an order raised a moment ago is searchable and jumps to
    // its row on the Purchases page.
    items: () =>
      getPurchases().map((order) => ({
        id: `purchase-${order.id}`,
        title: order.po,
        meta: `${order.supplier} · ${statusLabelPo(order.status)} · ${formatCurrency(order.total)}`,
        icon: 'cart',
        to: `/purchases?q=${encodeURIComponent(order.po)}`,
      })),
  },
  {
    key: 'movements',
    label: 'Movements',
    limit: 3,
    // The live ledger, so a movement recorded a moment ago is searchable and the
    // reference jumps straight to its row on the Stock Movements page.
    items: () =>
      getLedger().map((movement) => ({
        id: `movement-${movement.id}`,
        title: movement.ref,
        meta: `${movement.product} · ${typeLabel(movement.type)}`,
        icon: 'move',
        to: `/stock-movements?q=${encodeURIComponent(movement.ref)}`,
      })),
  },
]

const quickLinks = [
  { to: '/products', label: 'Products' },
  { to: '/stock-movements', label: 'Record a movement' },
  { to: '/purchases', label: 'Open purchases' },
  { to: '/reports', label: 'Reports' },
]

const groupIcons = {
  receipt: { icon: ReceiptText, text: 'text-teal-soft', bg: 'bg-teal/10' },
  cart: { icon: ShoppingCart, text: 'text-sky-400', bg: 'bg-sky-500/10' },
  move: { icon: ArrowLeftRight, text: 'text-accent-soft', bg: 'bg-accent/10' },
}

function Highlight({ text, term }) {
  const index = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1
  if (index < 0) return text
  return (
    <>
      {text.slice(0, index)}
      <mark className="bg-transparent font-semibold text-teal-soft">
        {text.slice(index, index + term.length)}
      </mark>
      {text.slice(index + term.length)}
    </>
  )
}

function ResultRow({ result, term, active, onHover, onChoose }) {
  const Icon = result.icon
  const tint =
    typeof result.icon === 'string'
      ? (groupIcons[result.icon] ?? groupIcons.move)
      : groupIcons.move

  return (
    <button
      type="button"
      onMouseEnter={onHover}
      onClick={onChoose}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors',
        active ? 'bg-teal/10' : 'hover:bg-white/5',
      )}
    >
      {result.thumb ? (
        <Thumb name={result.thumb.name} category={result.thumb.category} size="sm" />
      ) : result.person ? (
        <Avatar name={result.person} size="sm" tone="teal" />
      ) : typeof Icon === 'function' ? (
        <span className={cn(iconTile, 'bg-white/5 text-mute')}>
          <Icon className="h-4 w-4" />
        </span>
      ) : (
        <span className={cn(iconTile, tint.bg, tint.text)}>
          <tint.icon className="h-4 w-4" />
        </span>
      )}

      <span className="min-w-0 flex-1">
        <span className={cn('block truncate text-sm', active ? 'text-ink' : 'text-ink/85')}>
          <Highlight text={result.title} term={term} />
        </span>
        {result.meta && (
          <span className="block truncate text-xs text-mute/70">
            <Highlight text={result.meta} term={term} />
          </span>
        )}
      </span>

      {active ? (
        <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-teal-soft" />
      ) : (
        <span className="shrink-0 text-[11px] text-mute/50">{result.to.split('?')[0]}</span>
      )}
    </button>
  )
}

function Hint({ keys, children }) {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-mute/60">
      {keys.map((key) => (
        <kbd
          key={key}
          className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-edge bg-base px-1 text-[10px] font-semibold text-ink/70"
        >
          {key}
        </kbd>
      ))}
      {children}
    </span>
  )
}

export default function GlobalSearch({ className }) {
  const navigate = useNavigate()
  const [term, setTerm] = useState('')
  const [panelOpen, setPanelOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [active, setActive] = useState(0)
  const debounced = useDebounce(term, 150)

  const inputRef = useRef(null)
  const sheetInputRef = useRef(null)
  const wrapRef = useRef(null)
  useClickOutside(wrapRef, () => setPanelOpen(false), panelOpen)

  const groups = useMemo(() => {
    const needle = debounced.trim().toLowerCase()
    if (!needle) return []
    return sources
      .map((source) => ({
        key: source.key,
        label: source.label,
        items: source
          .items()
          .filter((item) =>
            `${item.title} ${item.meta ?? ''}`.toLowerCase().includes(needle),
          )
          .slice(0, source.limit),
      }))
      .filter((group) => group.items.length > 0)
  }, [debounced])

  const results = useMemo(() => groups.flatMap((group) => group.items), [groups])

  useEffect(() => setActive(0), [debounced])

  // Global focus shortcuts, ignored while typing in a field elsewhere.
  useEffect(() => {
    const onKey = (event) => {
      const target = event.target
      const typing =
        target instanceof HTMLElement &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
      const combo = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k'
      if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey) event.preventDefault()
      else if (combo) event.preventDefault()
      else return

      if (window.matchMedia('(min-width: 768px)').matches) {
        setPanelOpen(true)
        inputRef.current?.focus()
      } else {
        setSheetOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const choose = (result) => {
    setPanelOpen(false)
    setSheetOpen(false)
    setTerm('')
    navigate(result.to)
  }

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      setPanelOpen(false)
      setSheetOpen(false)
      event.currentTarget.blur()
      return
    }
    if (results.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((index) => (index + 1) % results.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => (index - 1 + results.length) % results.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(results[active])
    }
  }

  const list = (
    <div className="max-h-[60vh] overflow-y-auto p-1.5">
      {debounced.trim() === '' ? (
        <>
          <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-mute/60">
            Jump to
          </p>
          {quickLinks.map((link) => (
            <button
              key={link.to}
              type="button"
              onClick={() => {
                setPanelOpen(false)
                setSheetOpen(false)
                navigate(link.to)
              }}
              className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm text-mute transition-colors hover:bg-white/5 hover:text-ink"
            >
              <span className={cn(iconTile, 'bg-white/5 text-mute')}>
                <Search className="h-4 w-4" />
              </span>
              {link.label}
            </button>
          ))}
        </>
      ) : results.length === 0 ? (
        <p className="px-3 py-8 text-center text-sm text-mute">
          Nothing matches “{debounced.trim()}”.
        </p>
      ) : (
        groups.map((group) => (
          <div key={group.key} className="mb-1 last:mb-0">
            <p className="px-2.5 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-mute/60">
              {group.label}
            </p>
            {group.items.map((result) => (
              <ResultRow
                key={result.id}
                result={result}
                term={debounced.trim()}
                active={active === results.indexOf(result)}
                onHover={() => setActive(results.indexOf(result))}
                onChoose={() => choose(result)}
              />
            ))}
          </div>
        ))
      )}
    </div>
  )

  const footer = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-edge px-3 py-2">
      <Hint keys={['↑', '↓']}>navigate</Hint>
      <Hint keys={['Enter']}>open</Hint>
      <Hint keys={['Esc']}>close</Hint>
    </div>
  )

  return (
    <>
      {/* Inline bar: tablet and desktop */}
      <div ref={wrapRef} className={cn('relative hidden md:block', className)}>
        <SearchInput
          ref={inputRef}
          value={term}
          onChange={(event) => {
            setTerm(event.target.value)
            setPanelOpen(true)
          }}
          onFocus={() => setPanelOpen(true)}
          onKeyDown={onKeyDown}
          onClear={() => setTerm('')}
          placeholder="Search products, SKUs, suppliers…"
          aria-label="Global search"
        />
        {!panelOpen && !term && (
          <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden h-5 min-w-5 -translate-y-1/2 items-center justify-center rounded border border-edge bg-base px-1 text-[10px] font-semibold text-mute/70 lg:inline-flex">
            /
          </kbd>
        )}
        <AnimatePresence>
          {panelOpen && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
              className="absolute left-0 top-full z-50 mt-2 w-[26rem] max-w-[calc(100vw-3rem)] overflow-hidden rounded-xl border border-edge bg-card shadow-xl shadow-black/40"
            >
              {list}
              {footer}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Icon trigger: mobile */}
      <button
        type="button"
        onClick={() => setSheetOpen(true)}
        aria-label="Search"
        className="flex h-9 w-9 items-center justify-center rounded-lg text-mute transition-colors hover:bg-white/5 hover:text-ink md:hidden"
      >
        <Search className="h-5 w-5" />
      </button>

      <AnimatePresence>
        {sheetOpen && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Search WAREVO"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm md:hidden"
            onClick={(event) => event.target === event.currentTarget && setSheetOpen(false)}
          >
            <motion.div
              initial={{ y: -24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -24, opacity: 0 }}
              transition={{ type: 'spring', duration: 0.32, bounce: 0.12 }}
              className="rounded-b-2xl border-b border-edge bg-card"
            >
              <div className="flex items-center gap-2 px-3 pt-3">
                <SearchInput
                  ref={sheetInputRef}
                  value={term}
                  autoFocus
                  onChange={(event) => setTerm(event.target.value)}
                  onKeyDown={onKeyDown}
                  onClear={() => setTerm('')}
                  placeholder="Search products, SKUs, suppliers…"
                  aria-label="Global search"
                  className="flex-1"
                />
                <button
                  type="button"
                  onClick={() => setSheetOpen(false)}
                  className="rounded-lg p-2 text-mute transition-colors hover:bg-white/5 hover:text-ink"
                  aria-label="Close search"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-1 max-h-[70vh] overflow-y-auto pb-2">{list}</div>
              {footer}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
