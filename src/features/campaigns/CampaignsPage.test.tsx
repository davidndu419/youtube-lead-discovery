import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { CampaignsPage } from './CampaignsPage'

const fixture = vi.hoisted(() => ({
  status: 'DRAFT',
  operations: [] as string[],
  blocked: false,
}))
vi.mock('@/features/workspace/WorkspaceProvider', () => ({
  useWorkspace: () => ({
    workspace: { id: 'workspace' },
    capabilities: ['campaigns.manage'],
  }),
}))
vi.mock('@/features/youtube/youtube-api', () => ({
  useYouTubeStatus: () => ({
    data: { controls: { all: false, scanning: fixture.blocked } },
  }),
  youtubeAction: (
    _workspace: string,
    action: string,
    body: { id: string; operation?: string },
  ) => {
    if (action === 'campaignAction' && body.operation) {
      fixture.operations.push(body.operation)
      const states: Record<string, string> = {
        start: 'ACTIVE',
        pause: 'PAUSED',
        resume: 'ACTIVE',
        stop: 'STOPPED',
      }
      fixture.status = states[body.operation] ?? fixture.status
      return Promise.resolve(body.id)
    }
    return Promise.resolve({
      campaigns: [
        {
          id: body.id,
          name: 'Monitoring fixture',
          description: null,
          status: fixture.status,
          scan_mode: 'CONTINUOUS',
          monitoring_interval_minutes: 15,
          created_at: '2026-12-16T10:00:00Z',
          last_scan_at: null,
          next_scan_at: null,
        },
      ],
      videos: [],
      jobs: [],
    })
  },
}))
function openCampaign() {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={cache}>
      <MemoryRouter initialEntries={['/campaigns/8d111111-1111-4111-8111-111111111111']}>
        <Routes>
          <Route path="/campaigns/:id" element={<CampaignsPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
beforeEach(() => {
  fixture.status = 'DRAFT'
  fixture.operations = []
  fixture.blocked = false
})
it('uses the campaign controls and requires confirmation to stop', async () => {
  const user = userEvent.setup()
  const confirm = vi
    .spyOn(window, 'confirm')
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true)
  try {
    openCampaign()
    for (const name of [
      'Start campaign',
      'Pause campaign',
      'Resume campaign',
      'Scan now',
      'Stop campaign',
      'Stop campaign',
    ]) {
      await user.click(await screen.findByRole('button', { name }))
    }
    expect(await screen.findByText(/Stopped · Continuous monitoring/)).toBeVisible()
    expect(fixture.operations).toEqual(['start', 'pause', 'resume', 'scanNow', 'stop'])
    expect(
      screen.queryByRole('button', { name: 'Resume campaign' }),
    ).not.toBeInTheDocument()
  } finally {
    confirm.mockRestore()
  }
})
it('shows an active campaign waiting for global scanning to resume', async () => {
  fixture.status = 'ACTIVE'
  fixture.blocked = true
  openCampaign()
  expect(await screen.findByText(/Active · Continuous monitoring/)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Scan now' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Pause campaign' })).toBeEnabled()
  expect(screen.getByText(/scanning globally paused/i)).toBeVisible()
})
