import { createClient } from 'npm:@supabase/supabase-js@2.119.1'
import {
  AuthorizationError,
  correlationIdFor,
  requireWorkspaceAuthorization,
} from '../_shared/auth.ts'
import { errorResponse } from '../_shared/errors.ts'
import { videoId, type Cursor } from '../_shared/youtube/scan.ts'
import { reconcilePage } from '../_shared/youtube/reconciliation.ts'
import {
  isYouTubeBrowserOrigin,
  readOAuthReturnState,
  youtubeBrowserHeaders,
} from '../_shared/youtube/browser.ts'
import {
  asYouTubeError,
  safeYouTubeError,
  YouTubeError,
} from '../_shared/youtube/errors.ts'
import {
  type Admission,
  type DispatchContext,
  type QuotaLedger,
  YouTubeApiGateway,
} from '../_shared/youtube/gateway.ts'
import {
  createOAuthRequest,
  GoogleOAuth,
  scopeCapabilities,
  stateHash,
  TokenCipher,
} from '../_shared/youtube/oauth.ts'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function required(name: string) {
  const value = Deno.env.get(name)
  if (!value) throw new YouTubeError('GOOGLE_CONFIGURATION_MISSING')
  return value
}

function canonicalAppOrigin() {
  const value = required('YOUTUBE_APP_ORIGIN')
  if (value.startsWith('https://') && isYouTubeBrowserOrigin(value)) return value
  throw new YouTubeError('GOOGLE_CONFIGURATION_MISSING')
}

function googleConfig() {
  const redirectUri = required('GOOGLE_OAUTH_REDIRECT_URI')
  if (redirectUri !== `${required('SUPABASE_URL')}/functions/v1/youtube/callback`) {
    throw new YouTubeError('GOOGLE_CONFIGURATION_MISSING')
  }
  return {
    redirectUri,
    clientId: required('GOOGLE_OAUTH_CLIENT_ID'),
    clientSecret: required('GOOGLE_OAUTH_CLIENT_SECRET'),
  }
}

function cipher() {
  try {
    const { active, keys } = JSON.parse(required('YOUTUBE_REFRESH_TOKEN_ENCRYPTION_KEY'))
    if (
      typeof active !== 'string' ||
      !/^[a-z0-9_-]{1,32}$/i.test(active) ||
      !keys ||
      typeof keys !== 'object'
    )
      throw new Error()
    return new TokenCipher(active, keys)
  } catch {
    throw new YouTubeError('YOUTUBE_ENCRYPTION_KEY_INVALID')
  }
}

function database() {
  const client = createClient(
    required('SUPABASE_URL'),
    required('SUPABASE_SERVICE_ROLE_KEY'),
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  )
  async function rpc<T = unknown>(name: string, parameters: Record<string, unknown>) {
    const { data, error } = await client.rpc(name, parameters)
    if (error) {
      if (name === 'phase3_action') {
        if (error.code === '23505') throw new YouTubeError('DUPLICATE_VIDEO')
        if (error.code === 'P0001') throw asYouTubeError(error.message)
        if (['23502', '23514', '22P02'].includes(error.code))
          throw new YouTubeError('INVALID_REQUEST')
      }
      if (error.code === '42501')
        throw new AuthorizationError(
          403,
          'WORKSPACE_ACCESS_DENIED',
          'Workspace access was denied.',
          '',
        )
      if (error.code === '23505' && name === 'phase2a_connection_save')
        throw new YouTubeError('CONNECTION_ACTIVE')
      if (error.code === '55000') throw new YouTubeError('CONNECTION_CHANGED')
      if (error.code === '22023' || error.code === '22007' || error.code === '22008')
        throw new YouTubeError('INVALID_REQUEST')
      throw new YouTubeError('INTERNAL')
    }
    return data as T
  }
  return { client, rpc }
}

type DB = ReturnType<typeof database>
type EngagementWork = Owner & {
  id: string
  kind: 'publish' | 'monitor' | 'reconcile'
  lease: string
  video: string
  parent: string
  operator: string
  text: string
  started: string
  checkpoint: {
    page?: string
    match?: { id: string; published: string }
    ambiguous?: boolean
  }
}

async function runEngagement(db: DB, ticket: string) {
  const work = await db.rpc<EngagementWork | null>('phase8_claim', { p_ticket: ticket })
  if (!work) return new Response(null, { status: 403 })
  try {
    const { data: connection, error } = await db.client
      .from('youtube_connections')
      .select(
        'youtube_channel_id,granted_scopes,credential_revision,encrypted_refresh_token,encryption_key_version',
      )
      .eq('workspace_id', work.workspaceId)
      .eq('connection_status', 'CONNECTED')
      .maybeSingle()
    if (error) throw new YouTubeError('INTERNAL')
    if (!connection) throw new YouTubeError('REAUTHORIZATION_REQUIRED')
    const api = gateway(db)
    const context: DispatchContext = {
      ...work,
      revision: connection.credential_revision,
      purpose: work.kind === 'publish' ? 'PUBLISH' : 'MONITOR',
      engagement: { job: work.id, owner: work.lease },
    }
    if (work.kind === 'publish') {
      await db.rpc('phase8_reserve', {
        p_job: work.id,
        p_owner: work.lease,
        p_project: projectId(),
      })
      const published = await api.publish(
        context,
        async () => {
          if (
            connection.youtube_channel_id !== work.operator ||
            !scopeCapabilities(connection.granted_scopes).reply
          )
            throw new YouTubeError('WRITE_SCOPE_REQUIRED')
          const token = await cipher().open(
            connection.encrypted_refresh_token,
            connection.encryption_key_version,
            tokenContext(work.workspaceId, work.operator),
          )
          const tokens = await new GoogleOAuth(googleConfig()).refresh(
            token,
            connection.granted_scopes,
          )
          if (!scopeCapabilities(tokens.scopes).reply)
            throw new YouTubeError('WRITE_SCOPE_REQUIRED')
          return tokens.accessToken
        },
        work.parent,
        work.text,
        work.operator,
      )
      await db.rpc('phase8_published', {
        p_job: work.id,
        p_lease: work.lease,
        p_id: published.id,
        p_time: published.published,
      })
    } else {
      const page = await api.page(
        context,
        { apiKey: async () => required('YOUTUBE_DATA_API_KEY') },
        work.video,
        {
          parents: [{ id: work.parent, thread: work.parent }],
          reply: work.checkpoint.page,
        },
        100,
      )
      if (work.kind === 'monitor') {
        await db.rpc('phase8_observe', {
          p_monitor: work.id,
          p_owner: work.lease,
          p_rows: page.rows,
          p_next: page.cursor.reply ?? null,
        })
      } else {
        const { match, ambiguous } = reconcilePage(work, page.rows)
        if (!page.cursor.reply && match && !ambiguous) {
          await db.rpc('phase8_published', {
            p_job: work.id,
            p_lease: work.lease,
            p_id: match.id,
            p_time: match.published,
          })
        } else {
          const update = await db.client
            .from('reply_jobs')
            .update({
              checkpoint: { page: page.cursor.reply, match, ambiguous },
              lease: null,
              lease_until: null,
              publishing_status: page.cursor.reply
                ? 'PUBLICATION_UNKNOWN'
                : 'NEEDS_REVIEW',
              last_error: page.cursor.reply
                ? null
                : ambiguous
                  ? 'AMBIGUOUS_MATCH'
                  : 'NO_MATCH',
            })
            .eq('id', work.id)
            .eq('lease', work.lease)
          if (update.error) throw new YouTubeError('INTERNAL')
        }
      }
    }
  } catch (error) {
    await db.rpc('phase8_failure', {
      p_job: work.id,
      p_owner: work.lease,
      p_code: safeYouTubeError(error).code,
    })
  }
  return new Response(null, { status: 204 })
}
type Owner = { workspaceId: string; actorId: string; correlationId: string }
type State = {
  workspace_id: string
  actor_id: string
  revision: string
  verifier: string
}
type Status = {
  connection: { scopes: string[] } | null
  quota: unknown
  controls: { all: boolean }
}

function argumentsFor(context: Owner) {
  return {
    p_workspace: context.workspaceId,
    p_actor: context.actorId,
    p_correlation: context.correlationId,
  }
}

function projectId() {
  return Deno.env.get('GOOGLE_CLOUD_PROJECT_ID') ?? ''
}

function gateway(db: DB) {
  const ledger: QuotaLedger = {
    admit: (context, method, preflightError) =>
      context.engagement
        ? db.rpc<Admission>('phase8_admit', {
            p_job: context.engagement.job,
            p_owner: context.engagement.owner,
            p_project: projectId(),
            p_method: method,
            p_revision: context.revision,
            p_error: preflightError ?? null,
          })
        : context.scan
          ? db.rpc<Admission>('phase2b_admit', {
              p_job: context.scan.job,
              p_owner: context.scan.owner,
              p_project: projectId(),
              p_method: method,
              p_revision: context.revision,
              p_key: crypto.randomUUID(),
              p_preflight_error: preflightError ?? null,
            })
          : db.rpc<Admission>('phase2a_admit', {
              ...argumentsFor(context),
              p_project: projectId(),
              p_method: method,
              p_revision: context.revision,
              p_purpose: context.purpose,
              p_preflight_error: preflightError ?? null,
            }),
    finish: (id, outcome) =>
      db.rpc('phase2a_finish_attempt', {
        p_attempt: id,
        p_status: outcome.status,
        p_outcome: outcome.code,
        p_latency: outcome.latency,
        p_retryable: outcome.retryable,
        p_retry_after: outcome.retryAfter,
      }),
  }
  return new YouTubeApiGateway(ledger)
}

function tokenContext(workspace: string, channel: string) {
  return `youtube-refresh:${workspace}:${channel}`
}

function boundedSetting(name: string, fallback: number, min: number, max: number) {
  const value = Number(Deno.env.get(name) ?? fallback)
  return Number.isInteger(value) ? Math.min(max, Math.max(min, value)) : fallback
}

async function runScan(db: DB, workspace: string, job: string) {
  const lease = { p_job: job, p_owner: crypto.randomUUID() }
  const claimed = await db.rpc<{
    requested_by: string
    correlation_id: string
    youtube_video_id: string
    checkpoint: Cursor
    page_limit: number
    pages_completed: number
  } | null>('phase2b_claim', { ...lease, p_workspace: workspace })
  if (!claimed) return { job, claimed: false }
  try {
    // Scans feed automated qualification. No live collection until the derived-data review is resolved.
    if (await db.rpc<boolean>('phase9_held', { p_workspace: workspace }))
      throw new YouTubeError('WORKLOAD_PAUSED')
    const budget = await db.rpc<{ code?: string }>('phase2b_reserve', {
      ...lease,
      p_project: projectId(),
    })
    if (budget.code) throw asYouTubeError(budget.code)
    const { data: connection, error } = await db.client
      .from('youtube_connections')
      .select('credential_revision')
      .eq('workspace_id', workspace)
      .eq('connection_status', 'CONNECTED')
      .maybeSingle()
    if (error) throw new YouTubeError('INTERNAL')
    const context = {
      workspaceId: workspace,
      actorId: claimed.requested_by,
      correlationId: claimed.correlation_id,
      purpose: 'SCAN' as const,
      revision: connection?.credential_revision ?? null,
      scan: { job, owner: lease.p_owner },
    }
    const authorize = {
      apiKey: async () => {
        if (!connection) throw new YouTubeError('REAUTHORIZATION_REQUIRED')
        return required('YOUTUBE_DATA_API_KEY')
      },
    }
    const api = gateway(db)
    const video = await api.video(context, authorize, claimed.youtube_video_id)
    await db.rpc('phase2b_video', {
      ...lease,
      p_title: video.title,
      p_channel: video.channel,
      p_published: video.published,
    })
    let cursor = claimed.checkpoint
    for (let index = claimed.pages_completed; index < claimed.page_limit; index++) {
      await new Promise((resolve) =>
        setTimeout(resolve, boundedSetting('SCAN_PACING_MS', 750, 250, 3000)),
      )
      const page = await api.page(
        context,
        authorize,
        claimed.youtube_video_id,
        cursor,
        boundedSetting('SCAN_PAGE_SIZE', 10, 1, 50),
      )
      const saved = await db.rpc<{ status: string; cursor: Cursor }>('phase2b_page', {
        ...lease,
        p_index: index,
        p_rows: page.rows,
        p_cursor: page.cursor,
        p_threads: !cursor.parents?.length,
      })
      if (saved.status !== 'RUNNING') return { job, status: saved.status }
      cursor = saved.cursor
    }
  } catch (error) {
    const failure = safeYouTubeError(error)
    await db.rpc('phase2b_failure', {
      ...lease,
      p_code: failure.code,
      p_retry: failure.retryable,
      p_after: failure.retryAfter,
    })
  }
  return { job }
}

async function status(db: DB, context: Owner) {
  const value = await db.rpc<Status>('phase2a_status', {
    p_workspace: context.workspaceId,
    p_actor: context.actorId,
    p_project: projectId(),
  })
  return {
    ...value,
    capabilities: scopeCapabilities(value.connection?.scopes ?? []),
  }
}

async function start(
  db: DB,
  context: Owner,
  origin: string | null,
  enableReplies = false,
) {
  const config = googleConfig()
  const canonicalOrigin = canonicalAppOrigin()
  const returnOrigin = origin ?? canonicalOrigin
  const current = await status(db, context)
  if (!current.quota) throw new YouTubeError('QUOTA_CONFIGURATION_MISSING')
  if (current.controls.all) throw new YouTubeError('WORKLOAD_PAUSED')
  if (enableReplies && !current.connection)
    throw new YouTubeError('REAUTHORIZATION_REQUIRED')
  const request = await createOAuthRequest(config, enableReplies)
  const proof = await cipher().seal(
    JSON.stringify({ verifier: request.verifier, returnOrigin, enableReplies }),
    `youtube-oauth-state:${request.hash}`,
  )
  await db.rpc('phase2a_oauth_start', {
    ...argumentsFor(context),
    p_hash: request.hash,
    p_verifier: `${proof.version}:${proof.value}`,
  })
  if (enableReplies)
    await db.rpc('phase8_consent_event', { ...argumentsFor(context), p_complete: false })
  return { authorizationUrl: request.url }
}

async function callback(url: URL, correlationId: string) {
  const canonicalOrigin = canonicalAppOrigin()
  let destination = new URL('/youtube-connection', canonicalOrigin)
  try {
    if (url.searchParams.getAll('state').length !== 1)
      throw new YouTubeError('OAUTH_STATE_INVALID')
    const hash = await stateHash(url.searchParams.get('state') ?? '')
    const db = database()
    const [state] = await db.rpc<State[]>('phase2a_oauth_consume', { p_hash: hash })
    if (!state) throw new YouTubeError('OAUTH_STATE_INVALID')
    const keys = cipher()
    const [version, encrypted] = state.verifier.split(':')
    if (!version || !encrypted) throw new YouTubeError('OAUTH_STATE_INVALID')
    const { verifier, returnOrigin, enableReplies } = readOAuthReturnState(
      await keys.open(encrypted, version, `youtube-oauth-state:${hash}`),
      canonicalOrigin,
    )
    destination = new URL('/youtube-connection', returnOrigin)
    if (url.searchParams.has('error')) {
      throw new YouTubeError(
        url.searchParams.get('error') === 'access_denied'
          ? 'OAUTH_CANCELLED'
          : 'TOKEN_EXCHANGE_FAILED',
      )
    }
    const code = url.searchParams.get('code')
    if (url.searchParams.getAll('code').length !== 1 || !code || code.length > 4096)
      throw new YouTubeError('INVALID_REQUEST')
    const context = {
      workspaceId: state.workspace_id,
      actorId: state.actor_id,
      correlationId,
      revision: state.revision,
      purpose: 'CONNECTION_VERIFY' as const,
    }
    const oauth = new GoogleOAuth(googleConfig())
    const tokens = await oauth.exchange(code, verifier)
    if (enableReplies && !scopeCapabilities(tokens.scopes).reply)
      throw new YouTubeError('WRITE_SCOPE_REQUIRED')
    if (!tokens.refreshToken) throw new YouTubeError('REFRESH_TOKEN_MISSING')
    const { channel } = await gateway(db).dispatch(context, () =>
      Promise.resolve(tokens.accessToken),
    )
    const sealed = await keys.seal(
      tokens.refreshToken,
      tokenContext(context.workspaceId, channel.id),
    )
    await db.rpc('phase2a_connection_save', {
      ...argumentsFor(context),
      p_revision: state.revision,
      p_channel: channel.id,
      p_title: channel.title,
      p_avatar: channel.avatarUrl,
      p_ciphertext: sealed.value,
      p_key_version: sealed.version,
      p_expires: tokens.expiresAt,
      p_scopes: tokens.scopes,
    })
    if (enableReplies)
      await db.rpc('phase8_consent_event', { ...argumentsFor(context), p_complete: true })
    destination.searchParams.set('result', 'connected')
  } catch (error) {
    destination.searchParams.set(
      'result',
      error instanceof AuthorizationError
        ? 'OAUTH_STATE_INVALID'
        : safeYouTubeError(error).code,
    )
    destination.searchParams.set('reference', correlationId)
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: destination.href,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    },
  })
}

async function verify(db: DB, context: Owner) {
  const { data: connection, error } = await db.client
    .from('youtube_connections')
    .select(
      'youtube_channel_id, encrypted_refresh_token, encryption_key_version, granted_scopes, credential_revision',
    )
    .eq('workspace_id', context.workspaceId)
    .eq('connection_status', 'CONNECTED')
    .maybeSingle()
  if (error) throw new YouTubeError('INTERNAL')
  if (!connection) throw new YouTubeError('REAUTHORIZATION_REQUIRED')
  const keys = cipher()
  const aad = tokenContext(context.workspaceId, connection.youtube_channel_id)
  const dispatchContext = {
    ...context,
    revision: connection.credential_revision,
    purpose: 'IDENTITY_CHECK' as const,
  }
  const oauth = new GoogleOAuth(googleConfig())
  const refresh = async () => {
    const existing = await keys.open(
      connection.encrypted_refresh_token,
      connection.encryption_key_version,
      aad,
    )
    return { existing, tokens: await oauth.refresh(existing, connection.granted_scopes) }
  }
  let refreshed: Awaited<ReturnType<typeof refresh>> | undefined
  try {
    const result = await gateway(db).dispatch(dispatchContext, async () => {
      refreshed = await refresh()
      return refreshed.tokens.accessToken
    })
    if (!refreshed || result.channel.id !== connection.youtube_channel_id)
      throw new YouTubeError('REAUTHORIZATION_REQUIRED')
    const { existing, tokens } = refreshed
    const sealed = await keys.seal(tokens.refreshToken ?? existing, aad)
    const saved = await db.rpc<boolean>('phase2a_connection_refresh', {
      ...argumentsFor(context),
      p_revision: connection.credential_revision,
      p_title: result.channel.title,
      p_avatar: result.channel.avatarUrl,
      p_expires: tokens.expiresAt,
      p_scopes: tokens.scopes,
      p_ciphertext: sealed.value,
      p_key_version: sealed.version,
      p_reauthorize: false,
    })
    if (!saved) throw new YouTubeError('CONNECTION_CHANGED')
    return { channel: result.channel, attemptId: result.attempt.attemptId }
  } catch (failure) {
    if (
      failure instanceof YouTubeError &&
      ['REAUTHORIZATION_REQUIRED', 'YOUTUBE_UNAUTHORIZED', 'CHANNEL_MISSING'].includes(
        failure.code,
      )
    ) {
      await db.rpc('phase2a_connection_refresh', {
        ...argumentsFor(context),
        p_revision: connection.credential_revision,
        p_title: null,
        p_avatar: null,
        p_expires: null,
        p_scopes: null,
        p_ciphertext: null,
        p_key_version: null,
        p_reauthorize: true,
      })
    }
    throw failure
  }
}

async function disconnect(db: DB, context: Owner) {
  const removed = await db.rpc<{
    id: string | null
    channel: string | null
    ciphertext: string | null
    keyVersion: string | null
    revision: string
  }>('phase2a_disconnect', argumentsFor(context))
  let result = 'NOT_ATTEMPTED'
  if (removed.channel && removed.ciphertext && removed.keyVersion) {
    result = 'UNCONFIRMED'
    try {
      const token = await cipher().open(
        removed.ciphertext,
        removed.keyVersion,
        tokenContext(context.workspaceId, removed.channel),
      )
      const oauth = new GoogleOAuth(googleConfig())
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          if (await oauth.revoke(token)) result = 'REVOKED'
          break
        } catch {
          if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 300))
        }
      }
    } catch {
      // Local credentials are already removed. Audit the unconfirmed revocation.
    }
  }
  await db.rpc('phase2a_disconnect_finish', {
    ...argumentsFor(context),
    p_revision: removed.revision,
    p_connection: removed.id,
    p_result: result,
  })
  return { revocation: result }
}

function parseInput(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new YouTubeError('INVALID_REQUEST')
  return raw as Record<string, unknown>
}

export async function handleYoutube(request: Request) {
  const suppliedId = correlationIdFor(request)
  const correlationId = uuid.test(suppliedId) ? suppliedId : crypto.randomUUID()
  const origin = request.headers.get('origin')
  const headers = youtubeBrowserHeaders(origin)
  if (
    origin !== null &&
    (request.method === 'POST' || request.method === 'OPTIONS') &&
    !isYouTubeBrowserOrigin(origin)
  ) {
    return errorResponse(
      403,
      {
        code: 'ORIGIN_NOT_ALLOWED',
        category: 'AUTHORIZATION',
        message: 'This browser origin is not allowed to use YouTube Connection.',
        retryable: false,
      },
      correlationId,
      headers,
    )
  }
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  try {
    const url = new URL(request.url)
    if (request.method === 'POST' && url.pathname.endsWith('/youtube/engagement-tick')) {
      const input = parseInput(await request.json())
      if (typeof input.ticket !== 'string' || !uuid.test(input.ticket))
        throw new YouTubeError('INVALID_REQUEST')
      return await runEngagement(database(), input.ticket)
    }
    if (request.method === 'POST' && url.pathname.endsWith('/youtube/retention')) {
      const { ticket } = parseInput(await request.json())
      if (typeof ticket !== 'string' || !uuid.test(ticket))
        throw new YouTubeError('INVALID_REQUEST')
      const db = database()
      const finish = (p_action: string, p_data: object = {}) =>
        db.rpc('phase9_refresh', { p_ticket: ticket, p_action, p_data })
      const work = await db.rpc<{
        workspaceId: string
        actorId: string
        revision: string
        kind: string
        video: string | null
      } | null>('phase9_refresh', { p_ticket: ticket, p_action: 'claim' })
      if (!work) return new Response(null, { status: 403 })
      const context = {
        workspaceId: work.workspaceId,
        actorId: work.actorId,
        correlationId: crypto.randomUUID(),
      }
      try {
        if (work.kind === 'connection') {
          await verify(db, context)
          await finish('verified')
        } else if (work.kind === 'video' && work.video) {
          const data = await gateway(db).video(
            { ...context, revision: work.revision, purpose: 'VIDEO_VALIDATION' },
            { apiKey: async () => required('YOUTUBE_DATA_API_KEY') },
            work.video,
          )
          await finish('video', { ...data, id: work.video })
        } else await finish('failure')
      } catch (err) {
        await finish(
          safeYouTubeError(err).code === 'VIDEO_UNAVAILABLE' ? 'unavailable' : 'failure',
        )
      }
      return new Response(null, { status: 204 })
    }
    if (request.method === 'POST' && url.pathname.endsWith('/youtube/tick')) {
      const input = parseInput(await request.json())
      if (typeof input.ticket !== 'string' || !uuid.test(input.ticket))
        throw new YouTubeError('INVALID_REQUEST')
      const db = database()
      const tick = await db.rpc<{ workspace: string; job: string } | null>(
        'phase2b_tick',
        { p_ticket: input.ticket },
      )
      if (!tick) return new Response(null, { status: 403 })
      return Response.json(await runScan(db, tick.workspace, tick.job))
    }
    if (request.method === 'GET' && url.pathname.endsWith('/youtube/callback'))
      return await callback(url, correlationId)
    if (request.method !== 'POST' || !url.pathname.endsWith('/youtube'))
      throw new YouTubeError('INVALID_REQUEST')
    const raw = await request.text()
    if (raw.length > 65536) throw new YouTubeError('INVALID_REQUEST')
    let body: Record<string, unknown>
    try {
      body = parseInput(JSON.parse(raw))
    } catch {
      throw new YouTubeError('INVALID_REQUEST')
    }
    const { action, workspaceId } = body
    if (
      typeof workspaceId !== 'string' ||
      !uuid.test(workspaceId) ||
      typeof action !== 'string'
    )
      throw new YouTubeError('INVALID_REQUEST')
    const capability = [
      'personOutreach',
      'inbox',
      'status',
      'guard',
      'campaignList',
      'campaignDetail',
    ].includes(action)
      ? 'workspace.read'
      : ['manualReply', 'recheckPublication'].includes(action)
        ? 'publishing.manage'
        : ['campaignAction', 'refreshPerson'].includes(action)
          ? 'campaigns.manage'
          : ['controls', 'control', 'reconcile', 'scan', 'cancelScan'].includes(action)
            ? 'audit.read'
            : 'integrations.manage'
    const auth = await requireWorkspaceAuthorization(request, workspaceId, capability)
    const context = { workspaceId, actorId: auth.userId, correlationId }
    const db = database()
    let data: unknown
    switch (action) {
      case 'personOutreach': {
        if (typeof body.id !== 'string' || !uuid.test(body.id))
          throw new YouTubeError('INVALID_REQUEST')
        const history = db.client
          .from('reply_jobs')
          .select('published_at,campaign:campaigns(name)')
          .eq('workspace_id', workspaceId)
          .eq('person_id', body.id)
          .eq('publishing_status', 'PUBLISHED')
        const threads = db.client
          .from('conversations')
          .select('id,status,last_message_at,campaign:campaigns(name)')
          .eq('workspace_id', workspaceId)
          .eq('person_id', body.id)
          .order('last_message_at', { ascending: false })
          .limit(25)
        const [first, conversations] = await Promise.all([
          history.order('published_at').limit(1).maybeSingle(),
          threads,
        ])
        if (first.error || conversations.error) throw new YouTubeError('INTERNAL')
        data = { first: first.data, conversations: conversations.data }
        break
      }
      case 'inbox':
        if (
          ![
            'notifications',
            'notificationRead',
            'conversations',
            'conversationRead',
            'messages',
            'composer',
          ].includes(String(body.kind)) ||
          (body.id != null && (typeof body.id !== 'string' || !uuid.test(body.id)))
        )
          throw new YouTubeError('INVALID_REQUEST')
        data = await db.rpc('phase8_inbox', {
          p_workspace: workspaceId,
          p_actor: auth.userId,
          p_kind: body.kind,
          p_id: body.id ?? null,
          p_offset: Math.min(100000, Math.max(0, Number(body.offset) || 0)),
          p_search: String(body.search ?? '').slice(0, 150),
        })
        break
      case 'recheckPublication':
        if (typeof body.id !== 'string' || !uuid.test(body.id))
          throw new YouTubeError('INVALID_REQUEST')
        await db.rpc('phase8_recheck', {
          p_job: body.id,
          p_workspace: workspaceId,
          p_actor: auth.userId,
        })
        data = { state: 'PUBLICATION_UNKNOWN' }
        break
      case 'manualReply':
        if (
          typeof body.id !== 'string' ||
          !uuid.test(body.id) ||
          typeof body.key !== 'string' ||
          !uuid.test(body.key) ||
          typeof body.text !== 'string'
        )
          throw new YouTubeError('INVALID_REQUEST')
        data = await db.rpc('phase8_submit', {
          p_workspace: workspaceId,
          p_actor: auth.userId,
          p_target: body.id,
          p_follow: body.follow === true,
          p_key: body.key,
          p_text: body.text,
          p_publish: body.publish === true,
          p_ack: body.ack === true,
        })
        break
      case 'refreshPerson': {
        if (typeof body.id !== 'string' || !uuid.test(body.id))
          throw new YouTubeError('INVALID_REQUEST')
        const connection = await db.client
          .from('youtube_connections')
          .select('credential_revision')
          .eq('workspace_id', workspaceId)
          .eq('connection_status', 'CONNECTED')
          .maybeSingle()
        if (!connection.data) throw new YouTubeError('REAUTHORIZATION_REQUIRED')
        const channelId = await db.rpc<string | null>('claim_person_refresh', {
          p_workspace: workspaceId,
          p_actor: auth.userId,
          p_person: body.id,
        })
        if (!channelId) {
          data = { refreshed: false }
          break
        }
        const channel = await gateway(db).profile(
          {
            ...context,
            purpose: 'PROFILE_REFRESH',
            revision: connection.data.credential_revision,
          },
          { apiKey: async () => required('YOUTUBE_DATA_API_KEY') },
          channelId,
        )
        const saved = await db.client
          .from('people')
          .update({
            channel_title: channel.title,
            avatar_url: channel.avatarUrl,
            profile_data_status: 'AVAILABLE',
            profile_last_refreshed_at: new Date().toISOString(),
          })
          .eq('workspace_id', workspaceId)
          .eq('id', body.id)
          .eq('youtube_channel_id', channel.id)
          .select('id')
          .single()
        if (saved.error) throw new YouTubeError('INTERNAL')
        data = { refreshed: true }
        break
      }
      case 'campaignList':
      case 'campaignDetail': {
        const columns =
          'id,name,description,status,scan_mode,monitoring_interval_minutes,created_at,last_scan_at,next_scan_at,expected_prospect_language,preferred_reply_language,auto_translate_incoming,auto_detect_language'
        let query = db.client
          .from('campaigns')
          .select(columns)
          .eq('workspace_id', workspaceId)
          .order('created_at', { ascending: false })
        if (action === 'campaignDetail') {
          if (typeof body.id !== 'string' || !uuid.test(body.id))
            throw new YouTubeError('INVALID_REQUEST')
          query = query.eq('id', body.id)
        }
        const campaigns = await query
        if (campaigns.error) throw new YouTubeError('INTERNAL')
        if (action === 'campaignDetail' && !campaigns.data.length)
          throw new YouTubeError('INVALID_REQUEST')
        const ids = campaigns.data.map((c) => c.id)
        const videos = ids.length
          ? await db.client
              .from('campaign_videos')
              .select(
                'id,campaign_id,youtube_video_id,video_title,video_channel_id,video_channel_title,thumbnail_url,video_url,deactivated_at,scan_status,comments_fetched,new_comments_inserted,last_scan_at,next_scan_at,last_error_code',
              )
              .eq('workspace_id', workspaceId)
              .in('campaign_id', ids)
              .order('created_at')
          : { data: [], error: null }
        const jobs =
          action === 'campaignDetail'
            ? await db.client
                .from('scan_jobs')
                .select(
                  'id,youtube_video_id,status,created_at,finished_at,last_error_code,correlation_id',
                )
                .eq('workspace_id', workspaceId)
                .eq('campaign_id', body.id)
                .order('created_at', { ascending: false })
                .limit(30)
            : { data: [], error: null }
        if (videos.error || jobs.error) throw new YouTubeError('INTERNAL')
        data = { campaigns: campaigns.data, videos: videos.data, jobs: jobs.data }
        break
      }
      case 'campaignAction': {
        const { id, operation } = body
        if (
          typeof id !== 'string' ||
          !uuid.test(id) ||
          typeof operation !== 'string' ||
          ![
            'create',
            'edit',
            'add',
            'remove',
            'start',
            'pause',
            'resume',
            'stop',
            'scanNow',
          ].includes(operation)
        )
          throw new YouTubeError('INVALID_REQUEST')
        let input = parseInput(body.input ?? {})
        if (['start', 'resume', 'scanNow', 'add'].includes(operation)) {
          required('YOUTUBE_DATA_API_KEY')
          const current = await status(db, context)
          if (!current.quota) throw new YouTubeError('QUOTA_CONFIGURATION_MISSING')
        }
        if (operation === 'add') {
          let video: string
          try {
            video = videoId(input.url)
          } catch {
            throw new YouTubeError('INVALID_VIDEO_URL')
          }
          const target = await db.client
            .from('campaigns')
            .select('id')
            .eq('workspace_id', workspaceId)
            .eq('id', id)
            .maybeSingle()
          if (target.error || !target.data) throw new YouTubeError('INVALID_REQUEST')
          const existing = await db.client
            .from('campaign_videos')
            .select('id')
            .eq('workspace_id', workspaceId)
            .eq('campaign_id', id)
            .eq('youtube_video_id', video)
            .maybeSingle()
          if (existing.error) throw new YouTubeError('INTERNAL')
          if (existing.data) throw new YouTubeError('DUPLICATE_VIDEO')
          const connection = await db.client
            .from('youtube_connections')
            .select('credential_revision')
            .eq('workspace_id', workspaceId)
            .eq('connection_status', 'CONNECTED')
            .maybeSingle()
          if (connection.error) throw new YouTubeError('INTERNAL')
          if (!connection.data) throw new YouTubeError('REAUTHORIZATION_REQUIRED')
          const metadata = await gateway(db).video(
            {
              ...context,
              purpose: 'VIDEO_VALIDATION',
              revision: connection.data.credential_revision,
            },
            { apiKey: async () => required('YOUTUBE_DATA_API_KEY') },
            video,
          )
          input = { video, ...metadata }
        }
        data = await db.rpc('phase3_action', {
          ...argumentsFor(context),
          p_campaign: id,
          p_action: operation,
          p_input: input,
        })
        break
      }
      case 'control':
        if (typeof body.paused !== 'boolean' || typeof body.control !== 'string')
          throw new YouTubeError('INVALID_REQUEST')
        await db.rpc('phase2b_control', {
          ...argumentsFor(context),
          p_control: body.control,
          p_paused: body.paused,
        })
        data = { updated: true }
        break
      case 'guard': {
        const guard = await db.rpc<{ jobs: { id: string }[] }>('phase2b_guard', {
          p_workspace: workspaceId,
          p_actor: auth.userId,
          p_project: projectId(),
        })
        const names = new Map<string, string>()
        if (guard.jobs.length) {
          const campaignJobs = await db.client
            .from('scan_jobs')
            .select('id,campaign:campaigns!scan_jobs_campaign_id_fkey(name)')
            .eq('workspace_id', workspaceId)
            .in(
              'id',
              guard.jobs.map((job) => job.id),
            )
            .not('campaign_id', 'is', null)
          if (campaignJobs.error) throw new YouTubeError('INTERNAL')
          for (const row of campaignJobs.data) {
            const campaign = Array.isArray(row.campaign) ? row.campaign[0] : row.campaign
            if (campaign?.name) names.set(row.id, campaign.name)
          }
        }
        data = {
          ...guard,
          jobs: guard.jobs.map((job) => ({
            ...job,
            campaign_name: names.get(job.id) ?? null,
          })),
        }
        break
      }
      case 'scan': {
        if (required('SUPABASE_URL') !== 'https://kpiiaivxihdnmalrevxn.supabase.co')
          throw new YouTubeError('METHOD_NOT_ACTIVE')
        if (!['ONE_TIME', 'CONTINUOUS'].includes(String(body.mode ?? 'ONE_TIME')))
          throw new YouTubeError('INVALID_REQUEST')
        const job = await db.rpc<string>('phase2b_queue', {
          ...argumentsFor(context),
          p_video: videoId(body.url),
          p_mode: body.mode ?? 'ONE_TIME',
          p_pages: boundedSetting('SCAN_PAGE_LIMIT', 2, 1, 10),
          p_resume: body.resume === true,
        })
        data = await runScan(db, workspaceId, job)
        break
      }
      case 'cancelScan':
        if (typeof body.job !== 'string' || !uuid.test(body.job))
          throw new YouTubeError('INVALID_REQUEST')
        await db.rpc('phase2b_cancel', {
          p_workspace: workspaceId,
          p_actor: auth.userId,
          p_job: body.job,
        })
        data = { job: body.job }
        break
      case 'status':
        data = await status(db, context)
        break
      case 'connect':
        data = await start(db, context, origin, body.enableReplies === true)
        break
      case 'verify':
        data = await verify(db, context)
        break
      case 'disconnect':
        data = await disconnect(db, context)
        break
      case 'controls': {
        const { all, scanning, monitoring, publishing } = body
        if (
          [all, scanning, monitoring, publishing].some(
            (field) => typeof field !== 'boolean',
          )
        )
          throw new YouTubeError('INVALID_REQUEST')
        await db.rpc('phase2a_controls', {
          ...argumentsFor(context),
          p_all: all,
          p_scanning: scanning,
          p_monitoring: monitoring,
          p_publishing: publishing,
        })
        data = await status(db, context)
        break
      }
      case 'reconcile': {
        const { bucket, day, observed } = body
        if (
          typeof bucket !== 'string' ||
          !['general', 'search', 'upload'].includes(bucket) ||
          typeof day !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
          typeof observed !== 'number' ||
          !Number.isSafeInteger(observed) ||
          observed < 0 ||
          observed > 2147483647
        ) {
          throw new YouTubeError('INVALID_REQUEST')
        }
        data = await db.rpc('phase2a_reconcile', {
          ...argumentsFor(context),
          p_project: projectId(),
          p_bucket: bucket,
          p_day: day,
          p_observed: observed,
        })
        break
      }
      default:
        throw new YouTubeError('INVALID_REQUEST')
    }
    return Response.json({ data, correlationId }, { headers })
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return errorResponse(
        error.status,
        {
          code: error.code,
          category:
            error.status === 401
              ? 'AUTHENTICATION'
              : error.status === 403
                ? 'AUTHORIZATION'
                : 'INTERNAL',
          message: error.message,
          retryable: false,
          recoveryAction:
            error.status === 401 ? 'Sign in again.' : 'Check your workspace access.',
        },
        correlationId,
        headers,
      )
    }
    const failure =
      error instanceof YouTubeError ? asYouTubeError(error.code) : safeYouTubeError(error)
    return errorResponse(
      failure.status,
      {
        code: failure.code,
        category: failure.category,
        message: failure.message,
        retryable: failure.retryable,
        recoveryAction: failure.recoveryAction,
      },
      correlationId,
      headers,
    )
  }
}

Deno.serve(handleYoutube)
