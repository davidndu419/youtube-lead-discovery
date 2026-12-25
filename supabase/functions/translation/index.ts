import { createClient } from 'npm:@supabase/supabase-js@2.119.1'
import { corsHeaders } from '../_shared/cors.ts'
import {
  AuthorizationError,
  correlationIdFor,
  requireWorkspaceAuthorization,
} from '../_shared/auth.ts'
import {
  detectLanguageLocal,
  isSupportedProvider,
  supportedLanguages,
  TranslationGateway,
  translationProviders,
  type ProviderAccess,
  type TranslationProvider,
} from '../_shared/translation.ts'

function providerKey(provider: TranslationProvider): string {
  if (provider === 'deepl_free') {
    return Deno.env.get('DEEPL_API_KEY') ?? Deno.env.get('TRANSLATION_API_KEY') ?? ''
  }
  return Deno.env.get('AZURE_TRANSLATOR_KEY') ?? ''
}

function accessFor(provider: TranslationProvider): ProviderAccess {
  // Live external transfer and billing isolation remain locked until Phase 12 verification.
  return {
    key: providerKey(provider),
    region: Deno.env.get('AZURE_TRANSLATOR_REGION') ?? undefined,
    freeVerified: false,
    transferAllowed: false,
    model: translationProviders[provider].model,
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  const correlationId = correlationIdFor(req)
  const headers = { ...corsHeaders, 'Content-Type': 'application/json' }

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ error: 'SERVER_CONFIGURATION_ERROR' }), {
        status: 500,
        headers,
      })
    }

    const db = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    // 1. Health & configuration status check (server-side secret presence only, zero provider calls)
    if (body.health === true) {
      const token = req.headers.get('authorization')?.replace(/^Bearer /i, '') ?? ''
      const {
        data: { user },
      } = await db.auth.getUser(token)
      if (!user) {
        return new Response(JSON.stringify({ error: 'AUTHENTICATION_REQUIRED' }), {
          status: 403,
          headers,
        })
      }
      const deeplKey = providerKey('deepl_free').trim()
      const azureKey = providerKey('azure_translator_f0').trim()
      return new Response(
        JSON.stringify({
          data: {
            providers: {
              deepl_free: {
                configured: deeplKey.length > 0,
                freeKeyFormatValid: deeplKey.endsWith(':fx'),
                connectivityVerified: false,
                freeVerified: false,
                transferAllowed: false,
              },
              azure_translator_f0: {
                configured: azureKey.length > 0,
                freeKeyFormatValid: azureKey.length > 0,
                connectivityVerified: false,
                freeVerified: false,
                transferAllowed: false,
              },
            },
            liveDispatchLocked: true,
            supportedLanguages: supportedLanguages.map((l) => l.code),
          },
          correlationId,
        }),
        { status: 200, headers },
      )
    }

    // 2. Durable background worker ticket path
    if (typeof body.ticket === 'string') {
      if (!/^[0-9a-f-]{36}$/i.test(body.ticket)) {
        return new Response(null, { status: 400, headers })
      }
      const ticket = body.ticket
      const run = async (op: string, p: Record<string, unknown> = {}) => {
        const { data, error } = await db.rpc('phase7_worker', { ticket, op, p })
        if (error || data?.cancelled) throw new Error(error?.message ?? 'CANCELLED')
        return data
      }

      const claimed = await run('claim')
      const primary: TranslationProvider = isSupportedProvider(claimed.primary)
        ? claimed.primary
        : 'deepl_free'
      const order: TranslationProvider[] = [primary]
      if (isSupportedProvider(claimed.fallback) && claimed.fallback !== primary) {
        order.push(claimed.fallback)
      }

      const outcome = await TranslationGateway(
        order,
        claimed.task,
        accessFor,
        fetch,
        (provider) => run('reserve', { provider }),
        async (provider, res) => {
          await run('record', { provider, ...res })
        },
      )

      if (outcome !== 'COMPLETED') {
        await run('fail', { error: outcome })
      }
      return new Response(null, { status: 204, headers: corsHeaders })
    }

    // 3. Authenticated interactive actions
    const workspaceId = typeof body.workspaceId === 'string' ? body.workspaceId : ''
    const action = typeof body.action === 'string' ? body.action : ''
    const auth = await requireWorkspaceAuthorization(
      req,
      workspaceId,
      action === 'detectLanguage' ? 'campaigns.manage' : 'workspace.read',
    )

    if (action === 'detectLanguage') {
      const text = typeof body.text === 'string' ? body.text : ''
      const detected = detectLanguageLocal(text)
      return new Response(
        JSON.stringify({ data: detected, correlationId: auth.correlationId }),
        { status: 200, headers },
      )
    }

    if (action === 'supportedLanguages') {
      return new Response(
        JSON.stringify({
          data: {
            providers: translationProviders,
            languages: supportedLanguages,
          },
          correlationId: auth.correlationId,
        }),
        { status: 200, headers },
      )
    }

    return new Response(JSON.stringify({ error: 'INVALID_REQUEST' }), {
      status: 400,
      headers,
    })
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return new Response(
        JSON.stringify({
          error: {
            code: error.code,
            message: error.message,
            correlationId: error.correlationId,
          },
        }),
        { status: error.status, headers },
      )
    }
    return new Response(
      JSON.stringify({
        error: {
          code: 'TRANSLATION_WORKER_ERROR',
          message: 'Translation request could not complete.',
          correlationId,
        },
      }),
      { status: 400, headers },
    )
  }
})
