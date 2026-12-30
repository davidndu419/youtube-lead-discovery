import { lazy, Suspense } from 'react'
import { Recovery } from './Recovery'
import { Route, Routes } from 'react-router-dom'

import { AuthLayout } from '@/features/auth/AuthLayout'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { GuestRoute } from '@/features/auth/GuestRoute'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { SignInPage } from '@/features/auth/SignInPage'
import { SignUpPage } from '@/features/auth/SignUpPage'

import { NotFoundPage } from '@/features/foundation/NotFoundPage'
import { PlaceholderPage } from '@/features/foundation/PlaceholderPage'

import { navigationItems } from './navigation'

const AppShell = lazy(() =>
  import('@/components/layout/AppShell').then((m) => ({ default: m.AppShell })),
)
const AIControl = lazy(() =>
  import('@/features/ai/AIControl').then((m) => ({ default: m.AIControl })),
)
const CampaignsPage = lazy(() =>
  import('@/features/campaigns/CampaignsPage').then((m) => ({
    default: m.CampaignsPage,
  })),
)
const FoundationDashboard = lazy(() =>
  import('@/features/foundation/FoundationDashboard').then((m) => ({
    default: m.FoundationDashboard,
  })),
)
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const TranslationSettingsPage = lazy(() =>
  import('@/features/translation/TranslationSettingsPage').then((m) => ({
    default: m.TranslationSettingsPage,
  })),
)
const YouTubeConnectionPage = lazy(() =>
  import('@/features/youtube/YouTubeConnectionPage').then((m) => ({
    default: m.YouTubeConnectionPage,
  })),
)
const QuotaGuardPage = lazy(() =>
  import('@/features/youtube/QuotaGuardPage').then((m) => ({
    default: m.QuotaGuardPage,
  })),
)
const KeywordManagement = lazy(() =>
  import('@/features/keywords/KeywordManagement').then((m) => ({
    default: m.KeywordManagement,
  })),
)
const ProspectDirectory = lazy(() =>
  import('@/features/prospects/ProspectDirectory').then((m) => ({
    default: m.ProspectDirectory,
  })),
)
const Conversations = lazy(() =>
  import('@/features/conversations/Inbox').then((m) => ({ default: m.Conversations })),
)
const Notifications = lazy(() =>
  import('@/features/conversations/Inbox').then((m) => ({ default: m.Notifications })),
)
const Help = lazy(() => import('@/features/foundation/Help'))
const Discovery = lazy(() => import('@/features/keywords/Discovery'))
export function App() {
  return (
    <Recovery>
      <Suspense fallback={<p role="status">Loading SignalDesk...</p>}>
        <Routes>
          <Route element={<AuthLayout />}>
            <Route element={<GuestRoute />}>
              <Route path="sign-in" element={<SignInPage />} />
              <Route path="sign-up" element={<SignUpPage />} />
              <Route path="forgot-password" element={<ForgotPasswordPage />} />
            </Route>
            <Route path="reset-password" element={<ResetPasswordPage />} />
          </Route>
          <Route element={<ProtectedRoute />}>
            <Route element={<AppShell />}>
              <Route index element={<FoundationDashboard />} />
              <Route path="help" element={<Help />} />
              <Route path="lead-discovery" element={<Discovery />} />
              {navigationItems
                .filter(
                  (item) =>
                    ![
                      '/',
                      '/help',
                      '/lead-discovery',
                      '/campaigns',
                      '/keyword-management',
                      '/people',
                      '/potential-engagements',
                      '/ai-control-centre',
                      '/translation-settings',
                      '/conversations',
                      '/notifications',
                      '/settings',
                      '/youtube-connection',
                      '/quota-guard',
                    ].includes(item.path),
                )
                .map((item) => (
                  <Route
                    key={item.path}
                    path={item.path.slice(1)}
                    element={<PlaceholderPage item={item} />}
                  />
                ))}
              <Route path="keyword-management/:id?" element={<KeywordManagement />} />
              <Route path="people/:id?" element={<ProspectDirectory kind="people" />} />
              <Route
                path="potential-engagements/:id?"
                element={<ProspectDirectory kind="candidates" />}
              />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="ai-control-centre" element={<AIControl />} />
              <Route path="translation-settings" element={<TranslationSettingsPage />} />
              <Route path="conversations/:id?" element={<Conversations />} />
              <Route path="notifications" element={<Notifications />} />
              <Route path="campaigns" element={<CampaignsPage />} />
              <Route path="campaigns/new" element={<CampaignsPage create />} />
              <Route path="campaigns/:id" element={<CampaignsPage />} />
              <Route path="quota-guard" element={<QuotaGuardPage />} />
              <Route path="youtube-connection" element={<YouTubeConnectionPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </Recovery>
  )
}
