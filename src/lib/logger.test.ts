import { logger } from './logger'

describe('structured logger', () => {
  it('redacts secret-shaped fields', () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined)

    logger.info('safe event', {
      operation: 'test',
      refreshToken: 'must-not-appear',
      nested: { api_key: 'also-secret', safe: 'visible' },
    })

    const output = String(infoSpy.mock.calls[0]?.[0])
    expect(output).not.toContain('must-not-appear')
    expect(output).not.toContain('also-secret')
    expect(output).toContain('[REDACTED]')
    expect(output).toContain('visible')
  })
})
