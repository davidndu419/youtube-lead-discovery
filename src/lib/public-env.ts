import { z } from 'zod'

const publicEnvironmentSchema = z.object({
  VITE_SUPABASE_URL: z.url(),
  VITE_SUPABASE_ANON_KEY: z.string().min(1),
  VITE_APP_ENV: z
    .enum(['development', 'test', 'staging', 'production'])
    .default('development'),
  VITE_APP_VERSION: z.string().default('local'),
})

export type PublicEnvironment = z.infer<typeof publicEnvironmentSchema>

export function parsePublicEnvironment(environment: Record<string, unknown>) {
  return publicEnvironmentSchema.safeParse(environment)
}
