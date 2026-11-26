import {
  asYouTubeError,
  safeYouTubeError,
  YouTubeError,
  type YouTubeErrorCode,
} from './errors.ts'

type Decision =
  | 'ALLOW'
  | 'ALLOW_WITH_WARNING'
  | 'BLOCK_REQUEST'
  | 'DEFER_UNTIL_RESET'
  | 'ADMIN_ACTION_REQUIRED'

export interface Admission {
  attemptId: string
  decision: Decision
  code: string
  costVersion: number | null
  resetsAt: string
}

export interface DispatchContext {
  workspaceId: string
  actorId: string
  correlationId: string
  revision: string
  purpose: 'CONNECTION_VERIFY' | 'IDENTITY_CHECK'
}

export interface Outcome {
  status: number | null
  code: string
  latency: number
  retryable: boolean
  retryAfter: number | null
}

export interface QuotaLedger {
  admit(
    context: DispatchContext,
    method: 'channels.list',
    preflightError?: YouTubeErrorCode,
  ): Promise<Admission>
  finish(id: string, outcome: Outcome): Promise<void>
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function providerError(status: number, body: unknown) {
  const details = object(object(body).error).errors
  const reasons = Array.isArray(details)
    ? details.map((entry) => object(entry).reason)
    : []
  if (reasons.includes('quotaExceeded') || reasons.includes('dailyLimitExceeded'))
    return new YouTubeError('PROVIDER_QUOTA_EXHAUSTED')
  if (
    reasons.includes('authenticatedUserNotChannel') ||
    reasons.includes('youtubeSignupRequired') ||
    reasons.includes('channelNotFound')
  )
    return new YouTubeError('CHANNEL_MISSING')
  if (
    status === 429 ||
    reasons.includes('rateLimitExceeded') ||
    reasons.includes('userRateLimitExceeded')
  )
    return new YouTubeError('PROVIDER_RATE_LIMIT')
  if (status >= 500) return new YouTubeError('PROVIDER_OUTAGE')
  if (status === 401 || reasons.includes('insufficientPermissions'))
    return new YouTubeError('YOUTUBE_UNAUTHORIZED')
  if (status === 403) return new YouTubeError('PROVIDER_FORBIDDEN')
  if (status === 400) return new YouTubeError('INVALID_REQUEST')
  return new YouTubeError('UNEXPECTED_RESPONSE')
}

export function readChannel(body: unknown) {
  const data = object(body)
  if (!Array.isArray(data.items)) {
    if (object(data.pageInfo).totalResults === 0)
      throw new YouTubeError('CHANNEL_MISSING')
    throw new YouTubeError('UNEXPECTED_RESPONSE')
  }
  if (data.items.length === 0) throw new YouTubeError('CHANNEL_MISSING')
  if (data.items.length > 1 || data.nextPageToken)
    throw new YouTubeError('MULTIPLE_CHANNELS')
  const item = object(data.items[0])
  const snippet = object(item.snippet)
  if (
    typeof item.id !== 'string' ||
    !/^UC[A-Za-z0-9_-]{22}$/.test(item.id) ||
    typeof snippet.title !== 'string' ||
    !snippet.title ||
    snippet.title.length > 300
  ) {
    throw new YouTubeError('UNEXPECTED_RESPONSE')
  }
  const url = object(object(snippet.thumbnails).default).url
  return { id: item.id, title: snippet.title, avatarUrl: safeAvatar(url) }
}

function safeAvatar(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 2048) return null
  try {
    const url = new URL(raw)
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      (url.hostname.endsWith('.googleusercontent.com') ||
        url.hostname.endsWith('.ytimg.com'))
    )
      return url.href
  } catch {
    return null
  }
  return null
}

function retrySeconds(response: Response) {
  const value = response.headers.get('retry-after')
  if (!value) return null
  const seconds = /^\d+$/.test(value)
    ? Number(value)
    : Math.ceil((Date.parse(value) - Date.now()) / 1000)
  return Number.isFinite(seconds) ? Math.min(86400, Math.max(0, seconds)) : null
}

export class YouTubeApiGateway {
  constructor(
    private ledger: QuotaLedger,
    private transport: typeof fetch = fetch,
  ) {}

  async dispatch(context: DispatchContext, authorize: () => Promise<string>) {
    let accessToken: string
    try {
      accessToken = await authorize()
    } catch (error) {
      const failure = safeYouTubeError(error)
      const attempt = await this.ledger.admit(context, 'channels.list', failure.code)
      throw asYouTubeError(attempt.code)
    }
    const attempt = await this.ledger.admit(context, 'channels.list')
    if (attempt.decision !== 'ALLOW' && attempt.decision !== 'ALLOW_WITH_WARNING')
      throw asYouTubeError(attempt.code)

    const started = performance.now()
    const signal = AbortSignal.timeout(8000)
    let response: Response | undefined
    let failure: YouTubeError | undefined
    let channel: ReturnType<typeof readChannel> | undefined
    try {
      // This is the sole YouTube Data API transport in the application.
      response = await this.transport(
        'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true&maxResults=2&fields=nextPageToken,pageInfo(totalResults),items(id,snippet(title,thumbnails(default(url))))',
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal,
          redirect: 'error',
        },
      )
      const body: unknown = await response.json().catch(() => null)
      if (!response.ok) throw providerError(response.status, body)
      if (signal.aborted) throw new YouTubeError('NETWORK_TIMEOUT')
      channel = readChannel(body)
    } catch (error) {
      failure =
        error instanceof YouTubeError
          ? error
          : new YouTubeError(signal.aborted ? 'NETWORK_TIMEOUT' : 'NETWORK_FAILURE')
    }
    await this.ledger.finish(attempt.attemptId, {
      status: response?.status ?? null,
      code: failure?.code ?? 'SUCCESS',
      latency: Math.round(performance.now() - started),
      retryable: failure?.retryable ?? false,
      retryAfter: response ? retrySeconds(response) : null,
    })
    if (failure || !channel) throw failure ?? new YouTubeError('UNEXPECTED_RESPONSE')
    return { channel, attempt, correlationId: context.correlationId }
  }
}
