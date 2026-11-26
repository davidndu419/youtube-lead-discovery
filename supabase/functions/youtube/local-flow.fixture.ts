import { readScope } from '../_shared/youtube/oauth.ts'

const local = 'http://127.0.0.1:5173'
const canonical = 'https://youtube-lead-discovery.vercel.app'
const supabase = 'https://supabase.fixture.test'
const endpoint = `${supabase}/functions/v1/youtube`
const workspace = '11111111-1111-4111-8111-111111111111'
const actor = '22222222-2222-4222-8222-222222222222'
const revision = '33333333-3333-4333-8333-333333333333'
const channel = 'UCabcdefghijklmnopqrstuv'

function check(condition: unknown, description: string): asserts condition {
  if (!condition) throw new Error(description)
}

Deno.test(
  'Phase 2a browser flow through the actual handler with Google and Cloud fixtures',
  async () => {
    const environment = {
      SUPABASE_URL: supabase,
      SUPABASE_ANON_KEY: 'anon-fixture',
      SUPABASE_SERVICE_ROLE_KEY: 'service-fixture',
      GOOGLE_OAUTH_CLIENT_ID: 'google-client-fixture',
      GOOGLE_OAUTH_CLIENT_SECRET: 'google-secret-fixture',
      GOOGLE_OAUTH_REDIRECT_URI: `${endpoint}/callback`,
      GOOGLE_CLOUD_PROJECT_ID: 'fixture-project',
      YOUTUBE_APP_ORIGIN: canonical,
      YOUTUBE_REFRESH_TOKEN_ENCRYPTION_KEY: JSON.stringify({
        active: 'fixture',
        keys: { fixture: btoa('F'.repeat(32)) },
      }),
    }
    const previous = new Map(
      Object.keys(environment).map((key) => [key, Deno.env.get(key)]),
    )
    const realFetch = globalThis.fetch
    const realServe = Deno.serve

    for (const [key, value] of Object.entries(environment)) Deno.env.set(key, value)
    const states = new Map<string, string>()
    let connection: Record<string, unknown> | null = null
    const admissions = new Map<string, string>()
    const outcomes = new Set<string>()
    let dispatches = 0
    let exchanges = 0
    let lastChallenge = ''

    try {
      // Import the deployed entry point and call its handler directly in this process.
      Object.defineProperty(Deno, 'serve', { value: () => undefined })
      const { handleYoutube } = await import('./index.ts')
      Deno.serve = realServe

      globalThis.fetch = async (input, init) => {
        const request = new Request(input, init)
        const url = new URL(request.url)
        if (url.origin === supabase) {
          switch (url.pathname) {
            case '/auth/v1/user':
              return Response.json({ id: actor })
            case '/rest/v1/workspace_members':
              return Response.json([{ role: 'owner' }])
          }
          const params = await request.json()
          switch (url.pathname.split('/').at(-1)) {
            case 'phase2a_status':
              return Response.json({
                connection,
                quota: {
                  recorded: outcomes.size,
                  limit: 10000,
                  remaining: 10000 - outcomes.size,
                  stopped: false,
                },
                controls: {
                  all: false,
                  scanning: true,
                  monitoring: true,
                  publishing: true,
                },
              })
            case 'phase2a_oauth_start':
              states.set(params.p_hash, params.p_verifier)
              return Response.json(null)
            case 'phase2a_oauth_consume': {
              const proof = states.get(params.p_hash)
              states.delete(params.p_hash)
              return Response.json(
                proof
                  ? [
                      {
                        workspace_id: workspace,
                        actor_id: actor,
                        revision,
                        verifier: proof,
                      },
                    ]
                  : [],
              )
            }
            case 'phase2a_admit': {
              check(
                params.p_purpose === 'CONNECTION_VERIFY',
                'Unexpected gateway purpose',
              )
              check(params.p_method === 'channels.list', 'Unexpected gateway method')
              const attemptId = crypto.randomUUID()
              admissions.set(attemptId, params.p_correlation)
              return Response.json({
                attemptId,
                decision: 'ALLOW',
                code: 'ADMITTED',
                costVersion: 1,
                resetsAt: 'fixture',
              })
            }
            case 'phase2a_finish_attempt':
              check(admissions.has(params.p_attempt), 'Outcome has no linked admission')
              check(
                params.p_status === 200 && params.p_outcome === 'SUCCESS',
                'Outcome is not a successful identity request',
              )
              check(!outcomes.has(params.p_attempt), 'Duplicate outcome')
              outcomes.add(params.p_attempt)
              return Response.json(null)
            case 'phase2a_connection_save':
              check(params.p_channel === channel, 'Wrong channel was saved')
              check(
                typeof params.p_ciphertext === 'string' &&
                  params.p_ciphertext !== 'refresh-fixture',
                'Refresh token was not encrypted',
              )
              check(params.p_key_version === 'fixture', 'Wrong encryption key version')
              connection = {
                status: 'CONNECTED',
                channelId: channel,
                title: 'Fixture channel',
                scopes: params.p_scopes,
              }
              return Response.json(null)
          }
        }
        if (url.href === 'https://oauth2.googleapis.com/token') {
          const form = new URLSearchParams(await request.text())
          check(
            form.get('redirect_uri') === `${endpoint}/callback`,
            'Google callback URI changed',
          )
          check(
            form.get('grant_type') === 'authorization_code',
            'Unexpected OAuth grant type',
          )
          const verifier = form.get('code_verifier')
          check(verifier, 'Missing PKCE verifier')
          const digest = await crypto.subtle.digest(
            'SHA-256',
            new TextEncoder().encode(verifier),
          )
          const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
            .replaceAll('+', '-')
            .replaceAll('/', '_')
            .replace(/=+$/, '')
          check(
            challenge === lastChallenge,
            'State did not preserve the original PKCE verifier',
          )
          exchanges++
          return Response.json({
            access_token: 'access-fixture',
            refresh_token: 'refresh-fixture',
            token_type: 'Bearer',
            expires_in: 3600,
            scope: readScope,
          })
        }
        // Intercept the only Data API request when it reaches the gateway transport.
        if (
          url.hostname === 'www.googleapis.com' &&
          url.pathname === fixtureIdentityPath
        ) {
          check(
            url.searchParams.get('mine') === 'true',
            'Identity lookup is missing mine=true',
          )
          check(
            request.headers.get('authorization') === 'Bearer access-fixture',
            'OAuth token did not reach gateway transport',
          )
          check(
            admissions.size === dispatches + 1,
            'Provider dispatch did not follow quota admission',
          )
          dispatches++
          return Response.json({
            items: [{ id: channel, snippet: { title: 'Fixture channel' } }],
          })
        }
        throw new Error('Unexpected fixture request')
      }

      const post = (origin: string, action: string) =>
        handleYoutube(
          new Request(endpoint, {
            method: 'POST',
            headers: {
              origin,
              'content-type': 'application/json',
              authorization: 'Bearer fixture',
            },
            body: JSON.stringify({ action, workspaceId: workspace }),
          }),
        )

      const encryptionSetting = 'YOUTUBE_REFRESH_TOKEN_ENCRYPTION_KEY'
      Deno.env.set(encryptionSetting, 'malformed-key-fixture')
      const malformedKey = await post(local, 'connect')
      check(
        malformedKey.status === 503 &&
          (await malformedKey.json()).error.code === 'YOUTUBE_ENCRYPTION_KEY_INVALID' &&
          states.size === 0,
        'Invalid encryption configuration must fail before storing OAuth state',
      )
      Deno.env.set(encryptionSetting, environment.YOUTUBE_REFRESH_TOKEN_ENCRYPTION_KEY)

      for (const origin of [local, canonical]) {
        connection = null
        const preflight = await handleYoutube(
          new Request(endpoint, {
            method: 'OPTIONS',
            headers: { origin, 'access-control-request-method': 'POST' },
          }),
        )
        check(
          preflight.status === 204 &&
            preflight.headers.get('access-control-allow-origin') === origin,
          'Approved preflight failed',
        )
        check(preflight.headers.get('vary') === 'Origin', 'Origin is missing from Vary')

        const disconnected = await post(origin, 'status')
        check(
          disconnected.ok &&
            disconnected.headers.get('access-control-allow-origin') === origin,
          'Status failed CORS',
        )
        check(
          (await disconnected.json()).data.connection === null,
          'Fixture should start disconnected',
        )

        const authorize = await post(origin, 'connect')
        check(authorize.ok, 'OAuth start failed')
        const google = new URL((await authorize.json()).data.authorizationUrl)
        check(
          google.searchParams.get('redirect_uri') === `${endpoint}/callback`,
          'Google callback differs between origins',
        )
        lastChallenge = google.searchParams.get('code_challenge') ?? ''
        const state = google.searchParams.get('state')
        check(state, 'OAuth start did not return state')
        const callback = await handleYoutube(
          new Request(
            `${endpoint}/callback?state=${state}&code=fixture-code&returnOrigin=https://untrusted.example`,
            {
              headers: { origin: 'https://accounts.google.com' },
            },
          ),
        )
        check(
          callback.status === 303 &&
            callback.headers.get('location') ===
              `${origin}/youtube-connection?result=connected`,
          'Callback returned to the wrong origin',
        )
        const connected = await post(origin, 'status')
        const verified = (await connected.json()).data
        check(
          verified.connection.channelId === channel && verified.capabilities.read,
          'Verified channel was not visible to its owner',
        )
        const replay = await handleYoutube(
          new Request(`${endpoint}/callback?state=${state}&code=fixture-code`),
        )
        check(
          replay.headers
            .get('location')
            ?.startsWith(`${canonical}/youtube-connection?result=OAUTH_STATE_INVALID`),
          'Replayed state was accepted',
        )
      }

      const cancelStart = await post(local, 'connect')
      const cancelState = new URL(
        (await cancelStart.json()).data.authorizationUrl,
      ).searchParams.get('state')
      const cancelled = await handleYoutube(
        new Request(`${endpoint}/callback?state=${cancelState}&error=access_denied`),
      )
      check(
        cancelled.headers
          .get('location')
          ?.startsWith(`${local}/youtube-connection?result=OAUTH_CANCELLED`),
        'Cancelled OAuth did not return to loopback',
      )

      for (const method of ['POST', 'OPTIONS']) {
        const blocked = await handleYoutube(
          new Request(endpoint, {
            method,
            headers: { origin: `${canonical}.untrusted.example` },
          }),
        )
        check(
          blocked.status === 403 && !blocked.headers.has('access-control-allow-origin'),
          'Untrusted origin was allowed',
        )
      }
      check(
        exchanges === 2 &&
          dispatches === 2 &&
          admissions.size === 2 &&
          outcomes.size === 2,
        'Callback replay, cancellation or routing produced additional provider or ledger activity',
      )
    } finally {
      Deno.serve = realServe
      globalThis.fetch = realFetch
      for (const [key, value] of previous) {
        if (value === undefined) Deno.env.delete(key)
        else Deno.env.set(key, value)
      }
    }
  },
)

const fixtureIdentityPath = '/youtube/v3/channels'
