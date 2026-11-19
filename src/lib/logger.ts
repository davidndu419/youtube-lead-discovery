type LogLevel = 'debug' | 'info' | 'warn' | 'error'

interface LogContext {
  correlationId?: string
  service?: string
  operation?: string
  [key: string]: unknown
}

const redactedKeys = /token|secret|password|authorization|api[-_]?key/i

function redact(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redact)
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, nestedValue]) => [
        key,
        redactedKeys.test(key) ? '[REDACTED]' : redact(nestedValue),
      ]),
    )
  }

  return value
}

function write(level: LogLevel, message: string, context: LogContext = {}) {
  const safeContext = redact(context) as Record<string, unknown>
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...safeContext,
  }

  const method = level === 'debug' ? 'debug' : level === 'info' ? 'info' : level
  console[method](JSON.stringify(entry))
}

export const logger = {
  debug: (message: string, context?: LogContext) => write('debug', message, context),
  info: (message: string, context?: LogContext) => write('info', message, context),
  warn: (message: string, context?: LogContext) => write('warn', message, context),
  error: (message: string, context?: LogContext) => write('error', message, context),
}
