import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/Button'

export function NotFoundPage() {
  return (
    <section className="mx-auto max-w-xl py-16 text-center">
      <p className="text-sm font-semibold text-blue-700">404</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
        Page not found
      </h1>
      <p className="mt-3 text-slate-600">
        The requested destination is not part of the approved application navigation.
      </p>
      <div className="mt-6">
        <Button asChild>
          <Link to="/">Return to dashboard</Link>
        </Button>
      </div>
    </section>
  )
}
