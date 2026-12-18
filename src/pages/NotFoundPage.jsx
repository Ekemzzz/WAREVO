import { ArrowLeft, Compass } from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState } from '@/components/common'

export default function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <EmptyState
        icon={Compass}
        title="Page not found (404)"
        description="The page you're looking for doesn't exist or may have been moved."
      >
        <Link
          to="/"
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-[#04231a] transition-colors hover:bg-accent-strong"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </Link>
      </EmptyState>
    </div>
  )
}
