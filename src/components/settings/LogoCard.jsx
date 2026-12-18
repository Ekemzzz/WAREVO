import { useRef, useState } from 'react'
import { ImageOff, ImageIcon, Trash2, Upload } from 'lucide-react'

import { AccessNote, Button, ConfirmDialog } from '@/components/common'
import { LOGO_MAX_BYTES, LOGO_TYPES, logoProblem } from '@/utils/settings'
import { formatBytes } from './meta'

/** The four accepted types, in the short form a picker label wants. */
const ACCEPTED = LOGO_TYPES.map((type) => type.replace('image/', '')).join(', ')


//  The business logo.
 
//  A file is checked here *before* it is read — `logoProblem` is the same function the
//  service runs, so an oversized file is refused with the real number instead of being
//  base64'd into a rejection nobody can explain. What the card says about storage is
//  the truth of this build: the image is kept on the profile row, not in a Storage
//  bucket, and the receipt header is what reads it back. The disclosure panel below the
//  card carries that caveat.
 
export function LogoCard({ logo, busy = false, canManage = true, lockedReason = null, onUpload, onRemove }) {
  const inputRef = useRef(null)
  const [problem, setProblem] = useState(null)
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)

  const pick = () => inputRef.current?.click()

  const chosen = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const reason = logoProblem(file)
    if (reason) {
      setProblem(reason)
      return
    }
    setProblem(null)
    setPending(true)
    try {
      await onUpload(file)
    } finally {
      setPending(false)
    }
  }

  const working = busy || pending
  const set = Boolean(logo?.set)

  return (
    <div className="space-y-4">
      <AccessNote>{lockedReason}</AccessNote>

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-edge bg-base/60">
          {set ? (
            <img src={logo.src} alt="Current business logo" className="h-full w-full object-contain" />
          ) : (
            <ImageOff className="h-6 w-6 text-mute/50" aria-hidden="true" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-medium text-ink">
            <ImageIcon className="h-4 w-4 text-teal" aria-hidden="true" />
            {set ? 'A logo is set' : 'No logo on file'}
          </p>
          <p className="mt-0.5 text-xs text-mute">
            {set
              ? `Printed on the sales receipt header · held with the profile · ${formatBytes(logo.bytes)}`
              : `The receipt prints the business name alone until you add one. PNG, JPEG, WebP or SVG up to ${formatBytes(LOGO_MAX_BYTES)}.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={LOGO_TYPES.join(',')}
            onChange={chosen}
            className="sr-only"
            aria-label="Choose a logo file"
            data-testid="logo-input"
          />
          <Button variant="outline" size="sm" onClick={pick} disabled={working || !canManage}>
            <Upload className="h-3.5 w-3.5" />
            {set ? 'Replace' : 'Choose image'}
          </Button>
          {set && (
            <Button variant="ghost" size="sm" onClick={() => setConfirming(true)} disabled={working || !canManage}>
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </Button>
          )}
        </div>
      </div>

      {problem && (
        <p className="rounded-xl border border-danger/40 bg-danger/[0.07] px-3.5 py-2.5 text-xs leading-5 text-danger">
          {problem} Nothing was uploaded.
        </p>
      )}

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={async () => {
          setConfirming(false)
          await onRemove()
        }}
        title="Remove the business logo?"
        message="The sales receipt prints the business name alone until another image is set. The change is recorded in the log on this page."
        confirmLabel="Remove logo"
        tone="danger"
        busy={busy}
      />
    </div>
  )
}

/** Exported so the page can name the ceiling in its own copy without repeating it. */
export const LOGO_LIMIT_LABEL = `${formatBytes(LOGO_MAX_BYTES)} · ${ACCEPTED.toUpperCase()}`
