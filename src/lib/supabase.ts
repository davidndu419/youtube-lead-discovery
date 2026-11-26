import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import { AppError } from './errors'
import { parsePublicEnvironment } from './public-env'
import { type Database } from '@/types/database.generated'

let client: SupabaseClient<Database> | undefined

export function getSupabaseClient() {
  if (client) return client

  const parsed = parsePublicEnvironment(import.meta.env)
  if (!parsed.success) {
    if (import.meta.env.MODE === 'test') {
      client = createClient<Database>(
        'http://127.0.0.1:54321',
        'phase1-test-publishable-key',
      )
      return client
    }

    throw new AppError({
      code: 'PUBLIC_CONFIGURATION_INVALID',
      category: 'INTERNAL',
      message: 'The application is not configured for authentication.',
      retryable: false,
      recoveryAction:
        'Ask an administrator to verify the browser-safe Supabase settings.',
    })
  }

  client = createClient<Database>(
    parsed.data.VITE_SUPABASE_URL,
    parsed.data.VITE_SUPABASE_ANON_KEY,
    {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
      },
    },
  )

  return client
}

export type AppSupabaseClient = ReturnType<typeof getSupabaseClient>
