import { Badge, Button, Card } from '@/components/common'
import { cn } from '@/utils/cn'

export function SettingSection({ title, description, action, children, className, bodyClassName }) {
  return (
    <Card
      title={title}
      subtitle={description}
      action={action}
      className={className}
      bodyClassName={cn('space-y-4 p-5', bodyClassName)}
    >
      {children}
    </Card>
  )
}

export function SourceTag({ chosen, chosenLabel = 'Business choice', defaultLabel = 'System default' }) {
  return (
    <Badge tone={chosen ? 'accent' : 'neutral'} className="whitespace-nowrap">
      {chosen ? chosenLabel : defaultLabel}
    </Badge>
  )
}


//  The save bar shared by every form on the page.

//  It names the fields that actually differ from the stored row, because "Save changes"
//  on a screen with thirty inputs does not tell a person what they are about to write.
//  When the actor cannot write, the button stays visible and disabled with the reason
//  beside it — a hidden button would leave them hunting for a control that exists.
 
export function FormFooter({
  dirty = false,
  dirtyLabels = [],
  busy = false,
  canSave = true,
  lockedReason = null,
  onSave,
  onRevert,
  saveLabel = 'Save changes',
  revertLabel = 'Discard',
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-edge pt-4">
      <p className="min-w-0 text-xs text-mute" aria-live="polite">
        {lockedReason ? (
          <span className="text-warning/90">{lockedReason}</span>
        ) : dirty ? (
          <>
            <span className="font-medium text-ink">Not saved yet:</span>{' '}
            {dirtyLabels.join(', ')}
          </>
        ) : (
          'Everything here matches what is stored.'
        )}
      </p>
      <div className="flex items-center gap-2">
        {dirty && onRevert && (
          <Button variant="ghost" size="sm" onClick={onRevert} disabled={busy}>
            {revertLabel}
          </Button>
        )}
        <Button size="sm" onClick={onSave} disabled={busy || !dirty || !canSave}>
          {busy ? 'Saving…' : saveLabel}
        </Button>
      </div>
    </div>
  )
}

/** Bytes, the way a file picker would say it. */
export function formatBytes(value) {
  const bytes = Number(value)
  if (!Number.isFinite(bytes) || bytes <= 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
