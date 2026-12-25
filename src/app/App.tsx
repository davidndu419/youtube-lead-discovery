import { Route, Routes } from 'react-router-dom'

import { AppShell } from '@/components/layout/AppShell'
import { AIControl } from '@/features/ai/AIControl'
import { CampaignsPage } from '@/features/campaigns/CampaignsPage'
import { AuthLayout } from '@/features/auth/AuthLayout'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { GuestRoute } from '@/features/auth/GuestRoute'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { SignInPage } from '@/features/auth/SignInPage'
import { SignUpPage } from '@/features/auth/SignUpPage'
import { FoundationDashboard } from '@/features/foundation/FoundationDashboard'
import { NotFoundPage } from '@/features/foundation/NotFoundPage'
import { PlaceholderPage } from '@/features/foundation/PlaceholderPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { TranslationSettingsPage } from '@/features/translation/TranslationSettingsPage'
import { YouTubeConnectionPage } from '@/features/youtube/YouTubeConnectionPage'
import { QuotaGuardPage } from '@/features/youtube/QuotaGuardPage'

import { KeywordManagement } from '@/features/keywords/KeywordManagement'
import { ProspectDirectory } from '@/features/prospects/ProspectDirectory'
import { navigationItems } from './navigation'
import { Conversations, Notifications } from '@/features/conversations/Inbox'

export function App() {
  return (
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
          {navigationItems
            .filter(
              (item) =>
                ![
                  '/',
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
  )
}
