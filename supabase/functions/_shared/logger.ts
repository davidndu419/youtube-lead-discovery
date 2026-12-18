type ServerLogLevel = 'debug' | 'info' | 'warn' | 'error'

const secretKeyPattern = /token|secret|password|authorization|api[-_]?key/i

function redact(value: Record<string, unknown>): Record<string, unknown>
function redact(value: unknown): unknown
function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact)
  if (!value || typeof value !== 'object') return value

  return Object.fromEntries(
    Object.entries(value).map(([key, nested]) => [
      key,
      secretKeyPattern.test(key) ? '[REDACTED]' : redact(nested),
    ]),
  )
}

export function log(
  level: ServerLogLevel,
  message: string,
  context: Record<string, unknown> = {},
) {
  const entry = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    message,
    ...redact(context),
  })

  if (level === 'error') console.error(entry)
  else if (level === 'warn') console.warn(entry)
  else if (level === 'debug') console.debug(entry)
  else console.info(entry)
}
