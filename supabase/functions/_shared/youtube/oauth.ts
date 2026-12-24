import { YouTubeError } from './errors.ts'

export const readScope = 'https://www.googleapis.com/auth/youtube.readonly'
export const replyScope = 'https://www.googleapis.com/auth/youtube.force-ssl'

export function scopeCapabilities(scopes: string[]) {
  return {
    read: scopes.includes(readScope) || scopes.includes(replyScope),
    reply: scopes.includes(replyScope),
    upgradeRequired: !scopes.includes(replyScope),
  }
}

export interface GoogleConfig {
  clientId: string
  clientSecret: string
  redirectUri: string
}

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}

function decode(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(
    atob(value.replaceAll('-', '+').replaceAll('_', '/')),
    (character) => character.charCodeAt(0),
  )
}

async function hash(value: string) {
  return new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)),
  )
}

export async function stateHash(state: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(state)) throw new YouTubeError('OAUTH_STATE_INVALID')
  return Array.from(await hash(state), (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  )
}

export async function createOAuthRequest(config: GoogleConfig, enableReplies = false) {
  const state = base64url(crypto.getRandomValues(new Uint8Array(32)))
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)))
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: enableReplies ? [readScope, replyScope].join(' ') : readScope,
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent select_account',
    state,
    code_challenge: base64url(await hash(verifier)),
    code_challenge_method: 'S256',
  }).toString()
  return { url: url.href, hash: await stateHash(state), verifier }
}

type TokenResponse = {
  accessToken: string
  refreshToken: string | null
  expiresAt: string
  scopes: string[]
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

export class GoogleOAuth {
  constructor(
    private config: GoogleConfig,
    private transport: typeof fetch = fetch,
  ) {}

  exchange(code: string, verifier: string) {
    return this.token({
      code,
      code_verifier: verifier,
      redirect_uri: this.config.redirectUri,
      grant_type: 'authorization_code',
    })
  }

  refresh(refreshToken: string, scopes: string[]) {
    return this.token(
      { refresh_token: refreshToken, grant_type: 'refresh_token' },
      scopes,
    )
  }

  private async token(
    params: Record<string, string>,
    fallbackScopes?: string[],
  ): Promise<TokenResponse> {
    const refreshing = fallbackScopes !== undefined
    const response = await googlePost(this.transport, 'token', {
      ...params,
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
    })
    const body = record(await response.json().catch(() => null))
    if (!response.ok) {
      if (body.error === 'invalid_client' || body.error === 'unauthorized_client')
        throw new YouTubeError('GOOGLE_CONFIGURATION_MISSING')
      if (refreshing && body.error === 'invalid_grant')
        throw new YouTubeError('REAUTHORIZATION_REQUIRED')
      if (response.status === 429) throw new YouTubeError('PROVIDER_RATE_LIMIT')
      if (response.status >= 500) throw new YouTubeError('PROVIDER_OUTAGE')
      throw new YouTubeError(
        refreshing ? 'TOKEN_REFRESH_FAILED' : 'TOKEN_EXCHANGE_FAILED',
      )
    }
    if (
      typeof body.access_token !== 'string' ||
      !body.access_token ||
      typeof body.token_type !== 'string' ||
      body.token_type.toLowerCase() !== 'bearer' ||
      typeof body.expires_in !== 'number' ||
      !Number.isFinite(body.expires_in) ||
      body.expires_in <= 0 ||
      body.expires_in > 86400
    ) {
      throw new YouTubeError('UNEXPECTED_RESPONSE')
    }
    const scopes =
      typeof body.scope === 'string'
        ? [...new Set(body.scope.split(/\s+/).filter(Boolean))]
        : (fallbackScopes ?? [])
    if (!scopeCapabilities(scopes).read)
      throw new YouTubeError('REAUTHORIZATION_REQUIRED')
    return {
      accessToken: body.access_token,
      refreshToken:
        typeof body.refresh_token === 'string' && body.refresh_token
          ? body.refresh_token
          : null,
      expiresAt: new Date(Date.now() + body.expires_in * 1000).toISOString(),
      scopes,
    }
  }

  async revoke(refreshToken: string) {
    const response = await googlePost(this.transport, 'revoke', { token: refreshToken })
    await response.body?.cancel().catch(() => undefined)
    return response.ok
  }
}

async function googlePost(
  transport: typeof fetch,
  endpoint: 'token' | 'revoke',
  values: Record<string, string>,
) {
  const signal = AbortSignal.timeout(8000)
  try {
    return await transport(`https://oauth2.googleapis.com/${endpoint}`, {
      method: 'POST',
      body: new URLSearchParams(values),
      signal,
      redirect: 'error',
    })
  } catch {
    throw new YouTubeError(signal.aborted ? 'NETWORK_TIMEOUT' : 'NETWORK_FAILURE')
  }
}

export class TokenCipher {
  private encoder = new TextEncoder()

  constructor(
    private active: string,
    private keys: Record<string, string>,
  ) {
    if (!Object.hasOwn(keys, active))
      throw new YouTubeError('YOUTUBE_ENCRYPTION_KEY_INVALID')
  }

  private async key(version: string) {
    try {
      const encoded = Object.hasOwn(this.keys, version) ? this.keys[version] : undefined
      const raw = decode(encoded ?? '')
      if (raw.length !== 32) throw new Error()
      return await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [
        'encrypt',
        'decrypt',
      ])
    } catch {
      throw new YouTubeError('YOUTUBE_ENCRYPTION_KEY_INVALID')
    }
  }

  async seal(value: string, context: string) {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const cipher = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: this.encoder.encode(context) },
      await this.key(this.active),
      this.encoder.encode(value),
    )
    return {
      version: this.active,
      value: `${base64url(iv)}.${base64url(new Uint8Array(cipher))}`,
    }
  }

  async open(value: string, version: string, context: string) {
    const key = await this.key(version)
    try {
      const [iv, ciphertext, extra] = value.split('.')
      if (!iv || !ciphertext || extra !== undefined) throw new Error()
      const data = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: decode(iv), additionalData: this.encoder.encode(context) },
        key,
        decode(ciphertext),
      )
      return new TextDecoder().decode(data)
    } catch {
      throw new YouTubeError('REAUTHORIZATION_REQUIRED')
    }
  }
}
