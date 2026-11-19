import { Route, Routes } from 'react-router-dom'

import { AppShell } from '@/components/layout/AppShell'
import { FoundationDashboard } from '@/features/foundation/FoundationDashboard'
import { NotFoundPage } from '@/features/foundation/NotFoundPage'
import { PlaceholderPage } from '@/features/foundation/PlaceholderPage'

import { navigationItems } from './navigation'

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<FoundationDashboard />} />
        {navigationItems
          .filter((item) => item.path !== '/')
          .map((item) => (
            <Route
              key={item.path}
              path={item.path.slice(1)}
              element={<PlaceholderPage item={item} />}
            />
          ))}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
