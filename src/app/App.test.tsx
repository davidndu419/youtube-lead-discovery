import axe from 'axe-core'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const authMock = vi.hoisted(() => ({ authenticated: true, youtubeConnected: true }))
const workspace = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Phase 1 Workspace',
  created_at: '2026-11-26T00:00:00.000Z',
  updated_at: '2026-11-26T00:00:00.000Z',
}
const settings = {
  workspace_id: workspace.id,
  ai_mode_default: 'MANUAL',
  ai_primary_provider: null,
  ai_fallback_provider: null,
  automatic_ai_fallback: false,
  translation_enabled: false,
  translation_provider: null,
  preferred_language: 'en',
  automatic_translation: false,
  default_reply_language: 'ORIGINAL',
  default_publishing_mode: 'MANUAL',
  manual_score_threshold: 60,
  global_auto_publish_enabled: false,
  global_publish_pause: true,
  created_at: '2026-11-26T00:00:00.000Z',
  updated_at: '2026-11-26T00:00:00.000Z',
}

function queryFor(table: string) {
  const query = {
    select: () => query,
    eq: () => query,
    update: () => query,
    single: () =>
      Promise.resolve({
        data: table === 'workspaces' ? workspace : settings,
        error: null,
      }),
  }
  return query
}

vi.mock('@/lib/supabase', () => ({
  getSupabaseClient: () => ({
    auth: {
      getSession: () =>
        Promise.resolve({
          data: {
            session: authMock.authenticated
              ? {
                  user: {
                    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                    email: 'owner@example.test',
                  },
                }
              : null,
          },
          error: null,
        }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signOut: () => Promise.resolve({ error: null }),
    },
    rpc: (name: string) =>
      Promise.resolve(
        name === 'ensure_user_workspace'
          ? { data: [{ workspace_id: workspace.id, role: 'owner' }], error: null }
          : { data: null, error: null },
      ),
    from: (table: string) => queryFor(table),
    functions: {
      invoke: () =>
        Promise.resolve({
          data: {
            data: {
              connection: authMock.youtubeConnected
                ? {
                    status: 'CONNECTED',
                    channelId: 'UCabcdefghijklmnopqrstuv',
                    title: 'Verified fixture channel',
                    avatarUrl: null,
                    scopes: [],
                    verifiedAt: '2026-11-26T17:00:00Z',
                  }
                : null,
              quota: {
                recorded: authMock.youtubeConnected ? 2 : 0,
                limit: 2,
                remaining: authMock.youtubeConnected ? 0 : 2,
                stopped: authMock.youtubeConnected,
                resetsAt: '2026-11-27T08:00:00Z',
                day: '2026-11-26',
              },
              controls: {
                all: false,
                scanning: true,
                monitoring: true,
                publishing: true,
              },
              capabilities: { read: true, reply: false, upgradeRequired: true },
            },
          },
          error: null,
        }),
    },
  }),
}))

import { AppProviders } from './AppProviders'
import { App } from './App'
import { navigationItems } from './navigation'

function renderApp(initialEntry = '/') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AppProviders>
        <App />
      </AppProviders>
    </MemoryRouter>,
  )
}

describe('Authenticated application shell', () => {
  it('shows the verified channel and distinguishes measured usage from estimated capacity', async () => {
    renderApp('/youtube-connection?result=connected')
    expect(
      await screen.findByText('Verified fixture channel', {}, { timeout: 4000 }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('YouTube channel verified and connected.'),
    ).toBeInTheDocument()
    expect(screen.getByText(/App measured: 2 \/ 2 general units/)).toBeInTheDocument()
    expect(screen.getByText(/Estimated remaining: 0/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Verify channel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeEnabled()
  })
  beforeEach(() => {
    authMock.authenticated = true
    authMock.youtubeConnected = true
  })

  it('offers Connect YouTube when a signed-in owner has no connected channel', async () => {
    authMock.youtubeConnected = false
    renderApp('/youtube-connection')

    expect(await screen.findByRole('button', { name: 'Connect YouTube' })).toBeEnabled()
    expect(screen.getByRole('heading', { name: 'Disconnected' })).toBeInTheDocument()
    expect(
      screen.queryByText('The YouTube connection status could not be loaded.'),
    ).not.toBeInTheDocument()
  })

  it('restores the workspace and renders every planned navigation destination', async () => {
    renderApp()

    expect(
      await screen.findByRole('heading', {
        name: /welcome to phase 1 workspace/i,
      }),
    ).toBeInTheDocument()

    for (const item of navigationItems) {
      expect(screen.getAllByRole('link', { name: item.label }).length).toBeGreaterThan(0)
    }
  })

  it('redirects a logged-out protected request to sign-in', async () => {
    authMock.authenticated = false
    renderApp('/campaigns')

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Campaigns' })).not.toBeInTheDocument()
  })

  it('opens the real review route and communicates the hold', async () => {
    renderApp('/lead-discovery')

    expect(
      await screen.findByRole('heading', { name: 'Lead Discovery' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Live qualification is restricted/)).toBeInTheDocument()
    expect(screen.queryByText(/mock campaign/i)).not.toBeInTheDocument()
  })

  it('offers a draft with a validated interval only for continuous monitoring', async () => {
    const user = userEvent.setup()
    renderApp('/campaigns/new')
    const field = await screen.findByRole('spinbutton', {
      name: 'Monitoring interval (minutes)',
    })
    expect(field).toHaveAttribute('min', '15')
    expect(field).toHaveValue(60)
    await user.selectOptions(screen.getByLabelText('Scan mode'), 'ONE_TIME')
    expect(field).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create draft' })).toBeEnabled()
  })

  it('reopens onboarding and walks through a synthetic public thread', async () => {
    const user = userEvent.setup()
    renderApp('/help')
    expect(await screen.findByRole('heading', { name: 'Help & Setup' })).toBeVisible()
    expect(screen.getByText('Review channel access')).toBeVisible()
    await user.click(screen.getByText('Compare keyword decisions'))
    await user.click(screen.getByText('video editor hire me'))
    expect(screen.getByText(/Excluded. The positive phrase/)).toBeVisible()
    for (let i = 0; i < 5; i++)
      await user.click(screen.getByRole('button', { name: 'Next example' }))
    expect(screen.getByText(/Nothing will be sent/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Simulate publication' }))
    expect(screen.getByText(/Only a later reply/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Next example' }))
    expect(screen.getByText(/Uso un tel/)).toBeVisible()
  })
  it('opens and closes the mobile navigation dialog accessibly', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.click(await screen.findByRole('button', { name: 'Open navigation menu' }))
    expect(
      screen.getByRole('dialog', { name: 'Application navigation' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Close navigation menu' }))
    expect(
      screen.queryByRole('dialog', { name: 'Application navigation' }),
    ).not.toBeInTheDocument()
  })

  it('has no automatically detectable basic accessibility violations', async () => {
    renderApp()
    await screen.findByRole('heading', { name: /welcome to phase 1 workspace/i })

    const results = await axe.run(document.body, {
      rules: {
        'color-contrast': { enabled: false },
      },
    })

    expect(results.violations).toEqual([])
  })
})
