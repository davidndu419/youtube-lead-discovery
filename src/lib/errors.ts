export type ErrorCategory =
  | 'VALIDATION'
  | 'AUTHENTICATION'
  | 'AUTHORIZATION'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMIT'
  | 'PROVIDER'
  | 'INTERNAL'

export interface StructuredErrorShape {
  code: string
  category: ErrorCategory
  message: string
  retryable: boolean
  correlationId?: string
  recoveryAction?: string
}

export class AppError extends Error {
  readonly details: StructuredErrorShape

  constructor(details: StructuredErrorShape, options?: ErrorOptions) {
    super(details.message, options)
    this.name = 'AppError'
    this.details = details
  }
}

export function toStructuredError(error: unknown): StructuredErrorShape {
  if (error instanceof AppError) {
    return error.details
  }

  return {
    code: 'UNEXPECTED_ERROR',
    category: 'INTERNAL',
    message: 'An unexpected error occurred.',
    retryable: false,
    recoveryAction: 'Try again or contact support with the correlation ID.',
  }
}
