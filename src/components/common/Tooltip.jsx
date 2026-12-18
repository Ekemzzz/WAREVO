import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { cn } from '@/utils/cn'

const MARGIN = 8
const BUBBLE_H = 28


//  Tooltip geometry, in viewport coordinates, because the bubble is rendered into
//  a portal: a scrolling sidebar rail or table cell would clip an in-flow bubble.
//  `estW` keeps the bubble inside the window without a measure-then-move flicker.
 
function place(side, rect, label) {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const estW = Math.min(label.length * 6.4 + 18, vw - MARGIN * 2)
  const centerX = rect.left + rect.width / 2

  if (side === 'right') {
    return {
      left: Math.min(rect.right + MARGIN, vw - estW - MARGIN),
      top: rect.top + rect.height / 2,
      transform: 'translateY(-50%)',
    }
  }
  if (side === 'left') {
    return {
      left: Math.max(rect.left - MARGIN - estW, MARGIN),
      top: rect.top + rect.height / 2,
      transform: 'translateY(-50%)',
    }
  }
  if (side === 'bottom' || (side === 'top' && rect.top - MARGIN < BUBBLE_H + MARGIN)) {
    return {
      left: Math.min(Math.max(centerX, estW / 2 + MARGIN), vw - estW / 2 - MARGIN),
      top: Math.min(rect.bottom + MARGIN, vh - BUBBLE_H - MARGIN),
      transform: 'translateX(-50%)',
    }
  }
  return {
    left: Math.min(Math.max(centerX, estW / 2 + MARGIN), vw - estW / 2 - MARGIN),
    top: Math.max(rect.top - MARGIN, BUBBLE_H + MARGIN),
    transform: 'translate(-50%, -100%)',
  }
}


//  Hover/focus tooltip  used on collapsed sidebar icons and table row actions.
//  Wraps its trigger element; keeps a single child.
 
export function Tooltip({ label, side = 'top', className, children }) {
  const ref = useRef(null)
  const [pos, setPos] = useState(null)

  const show = () => {
    const el = ref.current
    if (el && label) setPos(place(side, el.getBoundingClientRect(), label))
  }
  const hide = () => setPos(null)

  // A scroll or resize invalidates fixed coordinates, so drop the bubble.
  useEffect(() => {
    if (!pos) return undefined
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [pos])

  if (!label) return children

  return (
    <span
      ref={ref}
      className={cn('relative inline-flex', className)}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {pos &&
        createPortal(
          <span
            role="tooltip"
            style={pos}
            className="pointer-events-none fixed z-[60] whitespace-nowrap rounded-md border border-edge bg-panel px-2 py-1 text-xs font-medium text-ink shadow-lg shadow-black/40"
          >
            {label}
          </span>,
          document.body,
        )}
    </span>
  )
}
