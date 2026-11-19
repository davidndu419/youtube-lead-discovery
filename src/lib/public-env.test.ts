import { parsePublicEnvironment } from './public-env'

describe('public environment validation', () => {
  it('accepts browser-safe configuration', () => {
    const result = parsePublicEnvironment({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'public-anon-key',
      VITE_APP_ENV: 'test',
      VITE_APP_VERSION: 'test-build',
    })

    expect(result.success).toBe(true)
  })

  it('rejects invalid project URLs', () => {
    const result = parsePublicEnvironment({
      VITE_SUPABASE_URL: 'not-a-url',
      VITE_SUPABASE_ANON_KEY: 'public-anon-key',
    })

    expect(result.success).toBe(false)
  })
})
