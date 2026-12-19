import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { ConfirmDialog } from '@/components/common'
import { useToast } from '@/context/ToastContext'
import { isDemoMode, signOut } from '@/services/sessionService'


//  Logout confirmation.
//
//  The dialog owns the flow and the guard, as it always did — what changed is that
//  confirming now ends the session instead of announcing that nothing could. It drops the
//  token, clears the resolved tenant so no stale workspace name survives into the next
//  screen, and hands over to the sign-in page.
//

export default function LogoutDialog({ open, onClose }) {
  const { push } = useToast()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const demo = isDemoMode()

  const confirm = async () => {
    if (busy) return
    setBusy(true)
    const result = await signOut()
    setBusy(false)
    onClose()

    if (!result.ok) {
      push({
        title: 'Sign-out did not complete',
        description: result.message,
        tone: 'danger',
      })
      return
    }
    if (result.demo) {
      push({
        title: 'No session to end',
        description: 'This build runs on demo data, so there is nothing signed in to sign out of.',
        tone: 'info',
      })
      return
    }
    push({ title: 'Signed out', description: 'Your records were left exactly as they stood.', tone: 'success' })
    navigate('/login', { replace: true })
  }

  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      title="Log out of WAREVO?"
      message={
        demo
          ? 'Nothing happens to your data. This build has no Supabase session attached yet, so there is no sign-in to end.'
          : 'Your browser stops holding the token that answers for you. Nothing changes in any register — the workspace and every row in it stay as they are, and signing back in returns to them.'
      }
      confirmLabel="Log out"
      busy={busy}
      deferClose
      onConfirm={confirm}
    />
  )
}
