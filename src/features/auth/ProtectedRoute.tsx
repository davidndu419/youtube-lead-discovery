import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { Button } from '@/components/ui/Button'
import { useAuth } from './AuthProvider'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'

export function ProtectedRoute() {
  const auth = useAuth()
  const workspace = useWorkspace()
  const location = useLocation()

  if (
    auth.status === 'loading' ||
    (auth.status === 'authenticated' && workspace.status === 'loading')
  ) {
    return (
      <div
        className="grid min-h-screen place-items-center bg-slate-50 text-sm font-medium text-slate-600"
        role="status"
      >
        Opening your secure workspace…
      </div>
    )
  }

  if (auth.status !== 'authenticated') {
    return (
      <Navigate
        replace
        state={{ from: `${location.pathname}${location.search}` }}
        to="/sign-in"
      />
    )
  }

  if (workspace.status === 'error') {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 px-4">
        <div className="max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-bold text-slate-950">Workspace unavailable</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">{workspace.error}</p>
          <Button className="mt-5" onClick={() => void workspace.refresh()}>
            Try again
          </Button>
        </div>
      </main>
    )
  }

  return <Outlet />
}
