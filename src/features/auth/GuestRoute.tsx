import { Navigate, Outlet } from 'react-router-dom'

import { useAuth } from './AuthProvider'

export function GuestRoute() {
  const auth = useAuth()
  if (auth.status === 'loading') {
    return (
      <p className="text-sm text-slate-600" role="status">
        Restoring your session…
      </p>
    )
  }
  return auth.status === 'authenticated' ? <Navigate replace to="/" /> : <Outlet />
}
