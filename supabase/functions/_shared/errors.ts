export type ServerErrorCategory =
  | 'VALIDATION'
  | 'AUTHENTICATION'
  | 'AUTHORIZATION'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMIT'
  | 'PROVIDER'
  | 'INTERNAL'

export interface ServerErrorBody {
  error: {
    code: string
    category: ServerErrorCategory
    message: string
    retryable: boolean
    correlationId: string
    recoveryAction?: string
  }
}

export function errorResponse(
  status: number,
  error: Omit<ServerErrorBody['error'], 'correlationId'>,
  correlationId: string,
  headers: HeadersInit = {},
) {
  return new Response(JSON.stringify({ error: { ...error, correlationId } }), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}
