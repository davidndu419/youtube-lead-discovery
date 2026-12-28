import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { useAuth } from './AuthProvider'

export function GuestRoute() {
  const auth = useAuth()
  const destination: unknown = (useLocation().state as { from?: unknown } | null)?.from
  const path =
    typeof destination === 'string' &&
    /^\/(?![\\/])/.test(destination) &&
    Array.from(destination).every((c) => c.charCodeAt(0) >= 32)
      ? destination
      : '/'
  if (auth.status === 'loading') {
    return (
      <p className="text-sm text-slate-600" role="status">
        Restoring your session…
      </p>
    )
  }
  return auth.status === 'authenticated' ? <Navigate replace to={path} /> : <Outlet />
}
