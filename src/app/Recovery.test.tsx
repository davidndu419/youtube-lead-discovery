import { render, screen } from '@testing-library/react'
import { Recovery } from './Recovery'
function Broken(): never {
  throw new Error('private fixture payload')
}
it('recovers from a failed route without putting the raw exception in the view', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    render(
      <Recovery>
        <Broken />
      </Recovery>,
    )
    expect(screen.getByRole('alert')).not.toHaveTextContent('private fixture payload')
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeEnabled()
    expect(screen.getByRole('link', { name: 'Return to dashboard' })).toHaveAttribute(
      'href',
      '/',
    )
  } finally {
    log.mockRestore()
  }
})
