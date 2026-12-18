import { AlertTriangle } from 'lucide-react'

import { Button } from './Button'
import { Modal } from './Modal'
import { Spinner } from './Spinner'

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title = 'Are you sure?',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  busy = false,
  deferClose = false,
}) {
  return (
    <Modal open={open} onClose={onClose} size="sm" label={title}>
      <div className="flex items-start gap-4">
        <div
          className={
            tone === 'danger'
              ? 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-danger/10 text-danger'
              : 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-warning/10 text-warning'
          }
        >
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-ink">{title}</h3>
          {message && <p className="mt-1 text-sm leading-5 text-mute">{message}</p>}
        </div>
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          {cancelLabel}
        </Button>
        <Button
          variant={tone === 'danger' ? 'danger' : 'primary'}
          disabled={busy}
          onClick={() => {
            onConfirm?.()
            if (!deferClose) onClose?.()
          }}
        >
          {busy && <Spinner className="h-4 w-4 text-white/80" />}
          {busy ? 'Working…' : confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
