import axe from 'axe-core'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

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

describe('Phase 0 application shell', () => {
  it('renders the foundation dashboard and every planned navigation destination', () => {
    renderApp()

    expect(
      screen.getByRole('heading', {
        name: /a reliable base for youtube lead discovery/i,
      }),
    ).toBeInTheDocument()

    for (const item of navigationItems) {
      expect(screen.getAllByRole('link', { name: item.label }).length).toBeGreaterThan(0)
    }
  })

  it('labels unfinished destinations honestly', () => {
    renderApp('/campaigns')

    expect(screen.getByRole('heading', { name: 'Campaigns' })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Not implemented yet' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/mock campaign/i)).not.toBeInTheDocument()
  })

  it('opens and closes the mobile navigation dialog accessibly', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.click(screen.getByRole('button', { name: 'Open navigation menu' }))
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

    const results = await axe.run(document.body, {
      rules: {
        'color-contrast': { enabled: false },
      },
    })

    expect(results.violations).toEqual([])
  })
})
