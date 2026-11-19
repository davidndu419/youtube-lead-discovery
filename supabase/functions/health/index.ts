import { corsHeaders } from '../_shared/cors.ts'
import { log } from '../_shared/logger.ts'

Deno.serve((request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const correlationId = request.headers.get('x-correlation-id') ?? crypto.randomUUID()
  log('info', 'Health check completed', { correlationId, service: 'health' })

  return Response.json(
    {
      data: {
        service: 'youtube-lead-discovery-api',
        status: 'ok',
        phase: 0,
      },
      correlationId,
    },
    { headers: corsHeaders },
  )
})
