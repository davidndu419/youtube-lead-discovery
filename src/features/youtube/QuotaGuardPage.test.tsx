import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QuotaGuardPage } from './QuotaGuardPage'

const api = vi.hoisted(() => ({ action: vi.fn(), role: 'owner' }))
vi.mock('./youtube-api', () => ({ youtubeAction: api.action }))
vi.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'user' } }),
}))
vi.mock('@/features/workspace/WorkspaceProvider', () => ({
  useWorkspace: () => ({ workspace: { id: 'workspace' }, role: api.role }),
}))
const guard = {
  project: 'dev-project',
  resetsAt: '2026-12-14T08:00:00Z',
  reconciledAt: '2026-12-13T18:00:00Z',
  lastVariance: 3,
  blocked: [
    {
      created_at: '2026-12-13T17:00:00Z',
      operation: 'videos.list',
      reason: 'WORKLOAD_PAUSED',
      correlation_id: 'corr-blocked',
    },
  ],
  controls: { all: false, scanning: true, monitoring: true, publishing: true },
  buckets: [
    { name: 'general', limit: 100, recorded: 70, reserved: 8, remaining: 22 },
    { name: 'search', limit: 100, recorded: 0, reserved: 0, remaining: 100 },
    { name: 'upload', limit: 100, recorded: 0, reserved: 0, remaining: 100 },
  ],
  jobs: [],
  usage: [
    {
      created_at: '2026-12-13T16:00:00Z',
      method_name: 'videos.list',
      purpose: 'SCAN',
      decision: 'ALLOW',
      charged_estimate: 1,
      outcome: 'SUCCESS',
      correlation_id: 'corr-used',
    },
  ],
  reservations: [
    {
      job_id: 'fixture-job',
      state: 'RESERVED',
      reserved_units: 10,
      consumed_units: 2,
      released_units: 0,
      expires_at: '2026-12-14T07:00:00Z',
      release_reason: null,
    },
  ],
}
function show(role: string) {
  api.role = role
  api.action
    .mockReset()
    .mockImplementation((_ws, action) => Promise.resolve(action === 'guard' ? guard : {}))
  render(
    <QueryClientProvider client={new QueryClient()}>
      <QuotaGuardPage />
    </QueryClientProvider>,
  )
}
it('shows the project meter, live holds, remaining units and Pacific reset', async () => {
  show('owner')
  expect(await screen.findByText('dev-project')).toBeVisible()
  const row = screen.getByRole('row', { name: /General 100 70 8 22/ })
  expect(within(row).getByText('22')).toBeVisible()
  expect(screen.getByRole('row', { name: /Search 100 0 0 100/ })).toBeVisible()
  expect(screen.getByRole('row', { name: /Video upload 100 0 0 100/ })).toBeVisible()
  expect(screen.getByText(/Pacific reset.*12\/14\/2026.*12:00:00 AM PST/)).toBeVisible()
  expect(screen.getByText(/Latest reconciliation.*Variance 3 units/)).not.toBeVisible()
  await userEvent.click(screen.getByText('Compare with provider observations'))
  await userEvent.click(screen.getByText('Advanced usage and reservation history'))
  expect(screen.getByText(/Latest reconciliation.*Variance 3 units/)).toBeVisible()
  expect(
    screen.getByRole('row', { name: /fixture-job SCAN RESERVED 10 2 0/ }),
  ).toBeVisible()
  expect(
    screen.getByRole('row', { name: /videos\.list SCAN ALLOW SUCCESS 1/ }),
  ).toBeVisible()
  expect(screen.getByRole('row', { name: /videos\.list WORKLOAD_PAUSED/ })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Run scan' })).toBeDisabled()
})
it.each(['owner', 'admin'])('lets the %s resume only scanning', async (role) => {
  show(role)
  await userEvent.click(await screen.findByRole('button', { name: 'Resume scanning' }))
  expect(api.action).toHaveBeenCalledWith('workspace', 'control', {
    control: 'scanning',
    paused: false,
  })
})
it('renders read-only states for workspace members', async () => {
  show('member')
  expect(await screen.findByText('scanning · Paused')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Resume scanning' })).toBeNull()
  expect(screen.queryByText('DEV video scan')).toBeNull()
})
