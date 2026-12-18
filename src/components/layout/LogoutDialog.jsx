import { ConfirmDialog } from '@/components/common'
import { useToast } from '@/context/ToastContext'


//  Logout confirmation. Authentication is intentionally not implemented yet,
//  the shell owns the flow and the guard, the auth step fills in the session.
 
export default function LogoutDialog({ open, onClose }) {
  const { push } = useToast()

  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      title="Log out of WAREVO?"
      message="Sign-out is completed in the authentication step. Nothing happens to your data, you stay in this demo session."
      confirmLabel="Log out"
      onConfirm={() =>
        push({
          title: 'Authentication not wired yet',
          description: 'Supabase session handling arrives in the auth step.',
          tone: 'info',
        })
      }
    />
  )
}
