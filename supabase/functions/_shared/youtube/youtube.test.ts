// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

import {
  type Admission,
  type DispatchContext,
  readChannel,
  YouTubeApiGateway,
} from './gateway.ts'
import {
  createOAuthRequest,
  GoogleOAuth,
  readScope,
  replyScope,
  scopeCapabilities,
  stateHash,
  TokenCipher,
} from './oauth.ts'

const config = {
  clientId: 'fixture-client',
  clientSecret: 'fixture-only',
  redirectUri: 'https://example.test/callback',
}
const channel = { id: 'UCabcdefghijklmnopqrstuv', snippet: { title: 'Fixture Channel' } }

describe('Google OAuth', () => {
  it('adds reply permission on explicit upgrade', async () => {
    const upgrade = new URL((await createOAuthRequest(config, true)).url)
    expect(upgrade.searchParams.get('scope')?.split(' ')).toEqual([readScope, replyScope])
  })
  it('creates a per-request state and an offline, read-only authorization URL with S256 PKCE', async () => {
    const first = await createOAuthRequest(config)
    const second = await createOAuthRequest(config)
    const url = new URL(first.url)
    expect(url.origin).toBe('https://accounts.google.com')
    expect(url.searchParams.get('scope')).toBe(readScope)
    expect(url.searchParams.get('redirect_uri')).toBe(config.redirectUri)
    expect(url.searchParams.get('access_type')).toBe('offline')
    expect(url.searchParams.get('include_granted_scopes')).toBe('true')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/)
    expect(url.href).not.toContain(first.verifier)
    expect(url.href).not.toContain(config.clientSecret)
    expect(await stateHash(url.searchParams.get('state') ?? '')).toBe(first.hash)
    expect(first.hash).not.toBe(second.hash)
    await expect(stateHash('invalid state')).rejects.toMatchObject({
      code: 'OAUTH_STATE_INVALID',
    })
  })

  it('exchanges the code server-side, parses granted scopes and refreshes without assuming token rotation', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          access_token: 'fixture-access',
          refresh_token: 'fixture-refresh',
          token_type: 'Bearer',
          expires_in: 3600,
          scope: `${readScope} ${readScope}`,
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          access_token: 'fixture-renewed',
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      )
    const oauth = new GoogleOAuth(config, transport)
    expect(await oauth.exchange('fixture-code', 'fixture-verifier')).toMatchObject({
      refreshToken: 'fixture-refresh',
      scopes: [readScope],
    })
    expect(transport.mock.calls[0]?.[1]?.body?.toString()).toContain(
      'code_verifier=fixture-verifier',
    )
    expect(await oauth.refresh('fixture-refresh', [readScope])).toMatchObject({
      accessToken: 'fixture-renewed',
      refreshToken: null,
      scopes: [readScope],
    })
    expect(scopeCapabilities([readScope])).toEqual({
      read: true,
      reply: false,
      upgradeRequired: true,
    })
    expect(scopeCapabilities([replyScope])).toEqual({
      read: true,
      reply: true,
      upgradeRequired: false,
    })
  })

  it('classifies revoked consent and outages without copying raw provider errors', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json(
          { error: 'invalid_grant', error_description: 'sensitive-provider-text' },
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
    const oauth = new GoogleOAuth(config, transport)
    await expect(oauth.refresh('fixture-refresh', [readScope])).rejects.toMatchObject({
      code: 'REAUTHORIZATION_REQUIRED',
      retryable: false,
    })
    await expect(oauth.refresh('fixture-refresh', [readScope])).rejects.toMatchObject({
      code: 'PROVIDER_OUTAGE',
      retryable: true,
    })
    expect(await oauth.revoke('fixture-refresh')).toBe(true)
    expect(transport.mock.calls[2]?.[1]?.body?.toString()).toBe('token=fixture-refresh')
  })

  it('encrypts with fresh IVs, binds ciphertext to its channel and reads older key versions', async () => {
    const keys = { v1: btoa('a'.repeat(32)), v2: btoa('b'.repeat(32)) }
    const old = new TokenCipher('v1', keys)
    const current = new TokenCipher('v2', keys)
    const first = await old.seal('refresh value', 'workspace:channel')
    expect(first.value).not.toContain('refresh value')
    expect((await old.seal('refresh value', 'workspace:channel')).value).not.toBe(
      first.value,
    )
    expect((await current.seal('refresh value', 'workspace:channel')).version).toBe('v2')
    expect(await current.open(first.value, first.version, 'workspace:channel')).toBe(
      'refresh value',
    )
    await expect(
      current.open(first.value, first.version, 'other-workspace:channel'),
    ).rejects.toMatchObject({ code: 'REAUTHORIZATION_REQUIRED' })
    await expect(
      current.open(first.value, 'unknown', 'workspace:channel'),
    ).rejects.toMatchObject({ code: 'YOUTUBE_ENCRYPTION_KEY_INVALID' })
  })
})

describe('YouTube API gateway', () => {
  const context: DispatchContext = {
    workspaceId: 'workspace',
    actorId: 'owner',
    correlationId: 'reference',
    revision: 'revision',
    purpose: 'IDENTITY_CHECK',
  }

  function setup(patch: Partial<Admission> = {}) {
    const admit = vi.fn().mockResolvedValue({
      attemptId: 'attempt',
      decision: 'ALLOW',
      code: 'ADMITTED',
      costVersion: 3,
      resetsAt: 'next reset',
      ...patch,
    })
    const finish = vi.fn().mockResolvedValue(undefined)
    const dispatch = vi.fn<typeof fetch>()
    return {
      admit,
      finish,
      dispatch,
      gateway: new YouTubeApiGateway({ admit, finish }, dispatch),
    }
  }

  it('sends a single manual write to the top-level parent and records an uncertain transport failure', async () => {
    const { admit, finish, dispatch, gateway } = setup()
    const publish = { ...context, purpose: 'PUBLISH' as const }
    dispatch.mockRejectedValueOnce(new TypeError('connection lost'))
    await expect(
      gateway.publish(publish, async () => 'fixture', 'top', 'Manual text', channel.id),
    ).rejects.toMatchObject({ code: 'NETWORK_FAILURE' })
    expect(admit).toHaveBeenCalledExactlyOnceWith(publish, 'comments.insert')
    expect(dispatch).toHaveBeenCalledTimes(1)
    const init = dispatch.mock.calls[0]?.[1]
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({
      snippet: { parentId: 'top', textOriginal: 'Manual text' },
    })
    expect(finish).toHaveBeenCalledWith(
      'attempt',
      expect.objectContaining({ status: null, code: 'NETWORK_FAILURE' }),
    )
  })

  it('refreshes one known channel through quota admission and validates the returned ID', async () => {
    const { admit, finish, dispatch, gateway } = setup()
    const refresh = { ...context, purpose: 'PROFILE_REFRESH' as const }
    const auth = { apiKey: () => Promise.resolve('fixture') }
    dispatch.mockResolvedValueOnce(Response.json({ items: [channel] }))
    expect(await gateway.profile(refresh, auth, channel.id)).toMatchObject({
      id: channel.id,
      title: 'Fixture Channel',
    })
    expect(admit).toHaveBeenCalledExactlyOnceWith(refresh, 'channels.list')
    expect(new URL(String(dispatch.mock.calls[0]?.[0])).searchParams.get('id')).toBe(
      channel.id,
    )
    expect(finish).toHaveBeenCalledTimes(1)
    dispatch.mockResolvedValueOnce(Response.json({ items: [channel] }))
    await expect(
      gateway.profile(refresh, auth, 'UC' + 'A'.repeat(22)),
    ).rejects.toMatchObject({ code: 'UNEXPECTED_RESPONSE' })
  })

  it('dispatches one authenticated identity request and links its outcome to the admission', async () => {
    const { admit, finish, dispatch, gateway } = setup({ decision: 'ALLOW_WITH_WARNING' })
    dispatch.mockResolvedValue(Response.json({ items: [channel] }))
    expect(
      await gateway.dispatch(context, () => Promise.resolve('access-fixture')),
    ).toMatchObject({
      channel: { id: channel.id, title: 'Fixture Channel', avatarUrl: null },
      correlationId: 'reference',
      attempt: { costVersion: 3 },
    })
    expect(admit).toHaveBeenCalledExactlyOnceWith(context, 'channels.list')
    const [url, request] = dispatch.mock.calls[0] ?? []
    expect(new URL(String(url)).searchParams.get('mine')).toBe('true')
    expect(request?.headers).toMatchObject({ Authorization: 'Bearer access-fixture' })
    expect(finish).toHaveBeenCalledExactlyOnceWith(
      'attempt',
      expect.objectContaining({ status: 200, code: 'SUCCESS' }),
    )
  })

  it.each([
    ['BLOCK_REQUEST', 'WORKLOAD_PAUSED'],
    ['DEFER_UNTIL_RESET', 'DAILY_LIMIT_REACHED'],
    ['DEFER_UNTIL_RESET', 'BUCKET_LIMIT_REACHED'],
    ['ADMIN_ACTION_REQUIRED', 'QUOTA_CONFIGURATION_MISSING'],
  ] as const)('never dispatches %s (%s)', async (decision, code) => {
    const { dispatch, finish, gateway } = setup({ decision, code })
    await expect(
      gateway.dispatch(context, () => Promise.resolve('fixture')),
    ).rejects.toMatchObject({ code })
    expect(dispatch).not.toHaveBeenCalled()
    expect(finish).not.toHaveBeenCalled()
  })

  it('records confirmed failed requests and retry hints', async () => {
    const { dispatch, finish, gateway } = setup()
    dispatch.mockResolvedValue(
      Response.json(
        { error: { errors: [{ reason: 'quotaExceeded' }] } },
        {
          status: 403,
          headers: { 'retry-after': '10' },
        },
      ),
    )
    await expect(
      gateway.dispatch(context, () => Promise.resolve('fixture')),
    ).rejects.toMatchObject({ code: 'PROVIDER_QUOTA_EXHAUSTED' })
    expect(finish).toHaveBeenCalledExactlyOnceWith(
      'attempt',
      expect.objectContaining({
        status: 403,
        code: 'PROVIDER_QUOTA_EXHAUSTED',
        retryAfter: 10,
        retryable: true,
      }),
    )
  })

  it('records ambiguous transport failure without a fabricated HTTP status', async () => {
    const { dispatch, finish, gateway } = setup()
    dispatch.mockRejectedValue(new TypeError('fixture fetch failure'))
    await expect(
      gateway.dispatch(context, () => Promise.resolve('fixture')),
    ).rejects.toMatchObject({ code: 'NETWORK_FAILURE' })
    expect(finish).toHaveBeenCalledExactlyOnceWith(
      'attempt',
      expect.objectContaining({ status: null, code: 'NETWORK_FAILURE' }),
    )
  })

  it('rejects missing channels and malformed identity data', () => {
    expect(() => readChannel({ items: [] })).toThrow(/did not return a YouTube channel/)
    expect(() => readChannel({ items: [channel], nextPageToken: 'extra' })).toThrow(
      /more than one channel/,
    )
    expect(() => readChannel({ items: [{ id: 'invalid' }] })).toThrow(
      /unexpected response/,
    )
  })
})
