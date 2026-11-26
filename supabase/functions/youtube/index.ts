import { createClient } from 'npm:@supabase/supabase-js@2.119.1'
import {
  AuthorizationError,
  correlationIdFor,
  requireWorkspaceAuthorization,
} from '../_shared/auth.ts'
import { errorResponse } from '../_shared/errors.ts'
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
      db.rpc<Admission>('phase2a_admit', {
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

async function start(db: DB, context: Owner, origin: string | null) {
  const config = googleConfig()
  const canonicalOrigin = canonicalAppOrigin()
  const returnOrigin = origin ?? canonicalOrigin
  const current = await status(db, context)
  if (!current.quota) throw new YouTubeError('QUOTA_CONFIGURATION_MISSING')
  if (current.controls.all) throw new YouTubeError('WORKLOAD_PAUSED')
  const request = await createOAuthRequest(config)
  const proof = await cipher().seal(
    JSON.stringify({ verifier: request.verifier, returnOrigin }),
    `youtube-oauth-state:${request.hash}`,
  )
  await db.rpc('phase2a_oauth_start', {
    ...argumentsFor(context),
    p_hash: request.hash,
    p_verifier: `${proof.version}:${proof.value}`,
  })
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
    const { verifier, returnOrigin } = readOAuthReturnState(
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
      if (await new GoogleOAuth(googleConfig()).revoke(token)) result = 'REVOKED'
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
    if (request.method === 'GET' && url.pathname.endsWith('/youtube/callback'))
      return await callback(url, correlationId)
    if (request.method !== 'POST' || !url.pathname.endsWith('/youtube'))
      throw new YouTubeError('INVALID_REQUEST')
    const raw = await request.text()
    if (raw.length > 4096) throw new YouTubeError('INVALID_REQUEST')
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
    const capability =
      action === 'status'
        ? 'workspace.read'
        : ['controls', 'reconcile'].includes(action)
          ? 'audit.read'
          : 'integrations.manage'
    const auth = await requireWorkspaceAuthorization(request, workspaceId, capability)
    const context = { workspaceId, actorId: auth.userId, correlationId }
    const db = database()
    let data: unknown
    switch (action) {
      case 'status':
        data = await status(db, context)
        break
      case 'connect':
        data = await start(db, context, origin)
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
