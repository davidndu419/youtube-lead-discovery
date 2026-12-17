import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { KeywordManagement } from './KeywordManagement'
import { keywordRequest, useProfiles } from './keyword-api'

vi.mock('@/features/workspace/WorkspaceProvider', () => ({
  useWorkspace: () => ({
    workspace: { id: 'workspace' },
    capabilities: ['campaigns.manage'],
  }),
}))
vi.mock('./keyword-api', () => ({
  useProfiles: vi.fn(() => ({ data: [] })),
  keywordRequest: vi.fn(() => Promise.resolve('version-1')),
}))

it('opens a new profile, rejects equivalent phrases and saves the configured draft', async () => {
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/keyword-management/new']}>
        <Routes>
          <Route path="/keyword-management/:id?" element={<KeywordManagement />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  expect(useProfiles).toHaveBeenCalledWith('workspace', undefined)
  await user.type(screen.getByLabelText('Profile name'), 'Editing requests')
  const prompts = within(screen.getByRole('group', { name: 'Positive keywords' }))
  const input = prompts.getByLabelText('One phrase per line')
  await user.type(input, 'Video editor\nVIDEO   EDITOR!')
  await user.click(prompts.getByRole('button', { name: 'Add positive keywords' }))
  expect(screen.getByRole('alert')).toHaveTextContent('distinct phrases')
  await user.clear(input)
  await user.type(input, 'busco editor')
  await user.click(prompts.getByRole('button', { name: 'Add positive keywords' }))
  await user.click(screen.getByRole('button', { name: 'Save draft' }))
  expect(keywordRequest).toHaveBeenCalledWith(
    'save_keyword_draft',
    expect.objectContaining({
      p_workspace: 'workspace',
      p_name: 'Editing requests',
      p_entries: [
        {
          phrase: 'busco editor',
          kind: 'POSITIVE',
          mode: 'PHRASE',
          enabled: true,
          hard: false,
          weight: 40,
        },
      ],
    }),
  )
})
