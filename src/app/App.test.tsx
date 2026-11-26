import axe from 'axe-core'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const authMock = vi.hoisted(() => ({ authenticated: true }))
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

describe('Phase 1 authenticated application shell', () => {
  beforeEach(() => {
    authMock.authenticated = true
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

  it('labels unfinished destinations honestly', async () => {
    renderApp('/campaigns')

    expect(await screen.findByRole('heading', { name: 'Campaigns' })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Not implemented yet' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/mock campaign/i)).not.toBeInTheDocument()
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
