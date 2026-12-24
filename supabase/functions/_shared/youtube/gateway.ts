import {
  asYouTubeError,
  safeYouTubeError,
  YouTubeError,
  type YouTubeErrorCode,
} from './errors.ts'
import { readPage, readVideo, type Cursor } from './scan.ts'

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
  retryAfter?: number | null
}

export interface DispatchContext {
  workspaceId: string
  actorId: string
  correlationId: string
  revision: string
  purpose:
    | 'CONNECTION_VERIFY'
    | 'IDENTITY_CHECK'
    | 'SCAN'
    | 'VIDEO_VALIDATION'
    | 'PROFILE_REFRESH'
    | 'PUBLISH'
    | 'MONITOR'
  engagement?: { job: string; owner: string }
  scan?: { job: string; owner: string }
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
    method:
      | 'channels.list'
      | 'videos.list'
      | 'commentThreads.list'
      | 'comments.list'
      | 'comments.insert',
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
  if (reasons.includes('commentsDisabled')) return new YouTubeError('COMMENTS_DISABLED')
  if (reasons.includes('parentCommentNotFound') || reasons.includes('commentNotFound'))
    return new YouTubeError('THREAD_UNAVAILABLE')
  if (reasons.includes('invalidPageToken')) return new YouTubeError('INVALID_PAGE_TOKEN')
  if (reasons.includes('videoNotFound')) return new YouTubeError('VIDEO_UNAVAILABLE')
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
  if (reasons.includes('keyInvalid') || reasons.includes('accessNotConfigured'))
    return new YouTubeError('GOOGLE_CONFIGURATION_MISSING')
  if (status === 401 || reasons.includes('insufficientPermissions'))
    return new YouTubeError('YOUTUBE_UNAUTHORIZED')
  if (status === 403) return new YouTubeError('PROVIDER_FORBIDDEN')
  if (status >= 400 && status < 500) return new YouTubeError('INVALID_REQUEST')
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

export type GatewayAuth = (() => Promise<string>) | { apiKey: () => Promise<string> }

export class YouTubeApiGateway {
  constructor(
    private ledger: QuotaLedger,
    private transport: typeof fetch = fetch,
  ) {}

  async dispatch(context: DispatchContext, authorize: () => Promise<string>) {
    const { value: channel, attempt } = await this.request(
      context,
      authorize,
      'channels.list',
      new URLSearchParams({
        part: 'snippet',
        mine: 'true',
        maxResults: '2',
        fields:
          'nextPageToken,pageInfo(totalResults),items(id,snippet(title,thumbnails(default(url))))',
      }),
      readChannel,
    )
    return { channel, attempt, correlationId: context.correlationId }
  }

  async profile(context: DispatchContext, authorize: GatewayAuth, id: string) {
    return (
      await this.request(
        context,
        authorize,
        'channels.list',
        new URLSearchParams({
          part: 'snippet',
          id,
          fields: 'items(id,snippet(title,thumbnails(default(url))))',
        }),
        (body) => {
          const channel = readChannel(body)
          if (channel.id !== id) throw new YouTubeError('UNEXPECTED_RESPONSE')
          return channel
        },
      )
    ).value
  }

  async video(context: DispatchContext, authorize: GatewayAuth, video: string) {
    return (
      await this.request(
        context,
        authorize,
        'videos.list',
        new URLSearchParams({
          part: 'snippet',
          id: video,
          fields:
            'items(id,snippet(title,channelId,channelTitle,thumbnails(default(url)),publishedAt))',
        }),
        (body) => readVideo(body, video),
      )
    ).value
  }

  async page(
    context: DispatchContext,
    authorize: GatewayAuth,
    video: string,
    cursor: Cursor,
    size: number,
  ) {
    const parent = cursor.parents?.[0]
    const fields =
      'id,snippet(videoId,parentId,authorChannelId,authorDisplayName,textOriginal,textDisplay,publishedAt,updatedAt,likeCount)'
    const params = new URLSearchParams({
      part: 'snippet',
      textFormat: 'plainText',
      maxResults: String(size),
    })
    if (parent) params.set('parentId', parent.id)
    else {
      params.set('videoId', video)
      params.set('order', 'time')
    }
    params.set(
      'fields',
      parent
        ? 'nextPageToken,items(' + fields + ')'
        : 'nextPageToken,items(id,snippet(totalReplyCount,topLevelComment(' +
            fields +
            ')))',
    )
    const token = parent ? cursor.reply : cursor.threads
    if (token) params.set('pageToken', token)
    return (
      await this.request(
        context,
        authorize,
        parent ? 'comments.list' : 'commentThreads.list',
        params,
        (body) => readPage(body, video, cursor),
      )
    ).value
  }

  async publish(
    context: DispatchContext,
    authorize: () => Promise<string>,
    parent: string,
    text: string,
    operator: string,
  ) {
    return (
      await this.request(
        context,
        authorize,
        'comments.insert',
        new URLSearchParams({ part: 'snippet' }),
        (body) => {
          const item = object(body)
          const snippet = object(item.snippet)
          if (
            typeof item.id !== 'string' ||
            !item.id ||
            snippet.parentId !== parent ||
            object(snippet.authorChannelId).value !== operator ||
            typeof snippet.publishedAt !== 'string' ||
            !Number.isFinite(Date.parse(snippet.publishedAt))
          )
            throw new YouTubeError('UNEXPECTED_RESPONSE')
          return { id: item.id, published: snippet.publishedAt }
        },
        { snippet: { parentId: parent, textOriginal: text } },
      )
    ).value
  }

  private async request<T>(
    context: DispatchContext,
    authorize: GatewayAuth,
    method: Parameters<QuotaLedger['admit']>[1],
    params: URLSearchParams,
    parse: (body: unknown) => T,
    payload?: Record<string, unknown>,
  ) {
    let headers: Record<string, string> | undefined
    const requestParams = new URLSearchParams(params)
    try {
      if (typeof authorize === 'function') {
        const accessToken = await authorize()
        headers = { Authorization: `Bearer ${accessToken}` }
      } else {
        requestParams.set('key', await authorize.apiKey())
      }
    } catch (error) {
      const failure = safeYouTubeError(error)
      const attempt = await this.ledger.admit(context, method, failure.code)
      throw asYouTubeError(attempt.code)
    }
    const attempt = await this.ledger.admit(context, method)
    if (attempt.decision !== 'ALLOW' && attempt.decision !== 'ALLOW_WITH_WARNING') {
      const failure = asYouTubeError(attempt.code)
      failure.retryAfter = attempt.retryAfter ?? null
      throw failure
    }

    const started = performance.now()
    const signal = AbortSignal.timeout(8000)
    let response: Response | undefined
    let failure: YouTubeError | undefined
    let value: T | undefined
    try {
      // This is the sole YouTube Data API transport in the application.
      response = await this.transport(
        'https://www.googleapis.com/youtube/v3/' +
          method.split('.')[0] +
          '?' +
          requestParams,
        {
          headers: payload ? { ...headers, 'Content-Type': 'application/json' } : headers,
          method: payload ? 'POST' : 'GET',
          body: payload ? JSON.stringify(payload) : undefined,
          signal,
          redirect: 'error',
        },
      )
      const body: unknown = await response.json().catch(() => null)
      if (!response.ok) throw providerError(response.status, body)
      if (signal.aborted) throw new YouTubeError('NETWORK_TIMEOUT')
      value = parse(body)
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
    if (failure) {
      failure.retryAfter = response ? retrySeconds(response) : null
      throw failure
    }
    if (value === undefined) throw new YouTubeError('UNEXPECTED_RESPONSE')
    return { value, attempt }
  }
}
