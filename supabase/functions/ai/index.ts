import { createClient } from 'npm:@supabase/supabase-js@2.119.1'
import { gateway, models, type Provider } from '../_shared/ai.ts'
const key = (provider: Provider) =>
  Deno.env.get(provider.toUpperCase() + '_API_KEY') ?? ''
Deno.serve(async (req) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization,apikey,content-type,x-client-info',
  }
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  try {
    const { ticket, health } = await req.json()
    const db = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )
    if (health) {
      const {
        data: { user },
      } = await db.auth.getUser(
        req.headers.get('authorization')?.replace(/^Bearer /i, '') ?? '',
      )
      if (!user) return new Response(null, { status: 403 })
      return Response.json({ Gemini: !!key('Gemini'), Groq: !!key('Groq') }, { headers })
    }
    if (typeof ticket !== 'string' || !/^[-0-9a-f]{36}$/.test(ticket)) throw Error()
    async function run(op: string, p: object = {}) {
      const { data, error } = await db.rpc('phase6_worker', { ticket, op, p })
      if (error || data?.cancelled) throw Error()
      return data
    }
    const { primary, task } = await run('claim')
    // Neither billing isolation nor permission for external processing is proven in Cloud DEV.
    const result = await gateway(
      [primary, primary === 'Gemini' ? 'Groq' : 'Gemini'],
      task,
      (provider) => ({
        key: key(provider),
        model: models[provider],
        freeVerified: false,
        transferAllowed: false,
      }),
      fetch,
      (provider) => run('reserve', { provider }),
      async (provider, r) => {
        await run('record', { provider, ...r })
      },
    )
    if (result !== 'COMPLETED') await run('fail', { error: result })
    return new Response(null, { status: 204 })
  } catch {
    return new Response(null, { status: 400 })
  }
})
