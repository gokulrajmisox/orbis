import { Link } from 'react-router-dom'

export function SessionRecovery({ message }: { message: string }) {
  if (!message.toLowerCase().includes('session')) return null
  return (
    <p className="mt-2 text-center text-xs text-ink-3">
      Your workspace session needs attention.{' '}
      <Link className="focus-ring text-accent underline" to="/app/reconciliation">
        Sign in or refresh access
      </Link>
      .
    </p>
  )
}
