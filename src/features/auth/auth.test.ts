import { authErrorMessage, mapAuthError } from './auth-errors'
import { resetPasswordSchema, signUpSchema } from './auth-schemas'

describe('authentication foundations', () => {
  it('validates sign-up and password confirmation without submitting', () => {
    const result = signUpSchema.safeParse({
      displayName: 'A',
      email: 'not-an-email',
      password: 'short',
      confirmPassword: 'different',
    })
    expect(result.success).toBe(false)
  })

  it('accepts a valid reset password pair', () => {
    expect(
      resetPasswordSchema.safeParse({
        password: 'correct horse battery staple',
        confirmPassword: 'correct horse battery staple',
      }).success,
    ).toBe(true)
  })

  it('maps provider errors to safe application messages', () => {
    expect(
      authErrorMessage({ code: 'invalid_credentials', message: 'raw provider detail' }),
    ).toBe('The email or password is incorrect.')
    const unknown = mapAuthError(new Error('database host and stack trace'))
    expect(unknown.message).not.toContain('database')
    expect(unknown.details.code).toBe('AUTHENTICATION_FAILED')
  })
})
