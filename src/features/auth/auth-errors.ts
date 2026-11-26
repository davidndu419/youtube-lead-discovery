import { AppError, type StructuredErrorShape } from '@/lib/errors'

const safeAuthErrors: Record<
  string,
  Omit<StructuredErrorShape, 'category' | 'retryable'>
> = {
  invalid_credentials: {
    code: 'INVALID_CREDENTIALS',
    message: 'The email or password is incorrect.',
    recoveryAction: 'Check your details or reset your password.',
  },
  email_not_confirmed: {
    code: 'EMAIL_NOT_CONFIRMED',
    message: 'Confirm your email address before signing in.',
    recoveryAction: 'Use the confirmation link sent to your email address.',
  },
  user_already_exists: {
    code: 'ACCOUNT_EXISTS',
    message: 'An account already exists for this email address.',
    recoveryAction: 'Sign in or reset your password.',
  },
  weak_password: {
    code: 'WEAK_PASSWORD',
    message: 'Choose a stronger password with at least 8 characters.',
    recoveryAction: 'Use a longer, unique password.',
  },
  over_email_send_rate_limit: {
    code: 'EMAIL_RATE_LIMIT',
    message: 'Too many email requests were made. Please wait before trying again.',
    recoveryAction: 'Wait a few minutes, then retry once.',
  },
  over_request_rate_limit: {
    code: 'AUTH_RATE_LIMIT',
    message:
      'Too many authentication attempts were made. Please wait before trying again.',
    recoveryAction: 'Wait a few minutes, then retry.',
  },
  same_password: {
    code: 'PASSWORD_UNCHANGED',
    message: 'Your new password must be different from your current password.',
    recoveryAction: 'Choose a different password.',
  },
  session_not_found: {
    code: 'SESSION_EXPIRED',
    message: 'Your secure session has expired.',
    recoveryAction: 'Request a new password recovery link.',
  },
}

function readStringProperty(value: unknown, property: string) {
  if (!value || typeof value !== 'object') return undefined
  const candidate = (value as Record<string, unknown>)[property]
  return typeof candidate === 'string' ? candidate : undefined
}

export function mapAuthError(error: unknown) {
  if (error instanceof AppError) return error

  const code = readStringProperty(error, 'code')
  const message = readStringProperty(error, 'message')?.toLowerCase()
  const normalizedCode =
    code ??
    (message?.includes('invalid login credentials')
      ? 'invalid_credentials'
      : undefined) ??
    (message?.includes('email not confirmed') ? 'email_not_confirmed' : undefined)

  const known = normalizedCode ? safeAuthErrors[normalizedCode] : undefined
  if (known) {
    return new AppError({
      ...known,
      category: 'AUTHENTICATION',
      retryable: normalizedCode?.includes('rate_limit') ?? false,
    })
  }

  return new AppError({
    code: 'AUTHENTICATION_FAILED',
    category: 'AUTHENTICATION',
    message: 'Authentication could not be completed securely.',
    retryable: true,
    recoveryAction: 'Try again. If the problem continues, contact an administrator.',
  })
}

export function authErrorMessage(error: unknown) {
  return mapAuthError(error).details.message
}
