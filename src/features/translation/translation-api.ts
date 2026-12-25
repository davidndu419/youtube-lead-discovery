import type { Json } from '@/types/database.generated'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { getSupabaseClient } from '@/lib/supabase'

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'pt-BR', label: 'Portuguese (Brazil)' },
  { code: 'de', label: 'German' },
  { code: 'ar', label: 'Arabic' },
  { code: 'hi', label: 'Hindi' },
  { code: 'ja', label: 'Japanese' },
  { code: 'zh-Hans', label: 'Chinese (Simplified)' },
  { code: 'zh-Hant', label: 'Chinese (Traditional)' },
] as const

export const TRANSLATION_PROVIDERS = {
  deepl_free: {
    id: 'deepl_free',
    label: 'DeepL API Free (v2)',
    freePolicy:
      'Requires a :fx key and the dedicated Free endpoint. Paid upgrades are blocked.',
    verifiedDate: '2026-12-24',
  },
  azure_translator_f0: {
    id: 'azure_translator_f0',
    label: 'Azure AI Translator (F0 Free v3.0)',
    freePolicy:
      'F0 free tier resource only (2M chars/month); requires F0 account verification.',
    verifiedDate: '2026-12-24',
  },
} as const

export function languageLabel(code: string | null | undefined): string {
  if (!code || code === 'und') return 'Undetermined'
  const match = SUPPORTED_LANGUAGES.find(
    (l) => l.code.toLowerCase() === code.trim().toLowerCase(),
  )
  return match ? `${match.label} (${match.code})` : code
}

export const translationStatusSchema = z.object({
  enabled: z.boolean(),
  paused: z.boolean(),
  provider: z.string(),
  fallbackProvider: z.string().nullable(),
  autoFallback: z.boolean(),
  preferredLanguage: z.string(),
  automaticTranslation: z.boolean(),
  outgoingEnabled: z.boolean(),
  defaultReplyLanguage: z.string(),
  charLimit: z.number(),
  requestLimit: z.number(),
  configVersion: z.number(),
  liveDispatchLocked: z.boolean(),
  lockReason: z.string(),
  usage: z.object({
    charsUsed30d: z.number(),
    charsLimit: z.number(),
    estimatedCharsRemaining: z.number(),
    requests24h: z.number(),
    requestLimit24h: z.number(),
    estimatedRequestsRemaining: z.number(),
    cacheHits30d: z.number(),
    errors30d: z.number(),
    blocked30d: z.number(),
  }),
  cache: z.object({
    validEntries: z.number(),
    supersededEntries: z.number(),
  }),
  recent: z.array(
    z.object({
      id: z.string(),
      source_entity_type: z.string(),
      source_entity_id: z.string(),
      source_language: z.string(),
      target_language: z.string(),
      provider: z.string().nullable(),
      model: z.string().nullable(),
      state: z.string(),
      error: z.string().nullable(),
      character_estimate: z.number(),
      created_at: z.string(),
      finished_at: z.string().nullable(),
    }),
  ),
  recentErrors: z.array(
    z.object({
      id: z.string(),
      provider: z.string(),
      model: z.string(),
      source_language: z.string(),
      target_language: z.string(),
      error_category: z.string().nullable(),
      created_at: z.string(),
    }),
  ),
})

export type TranslationStatus = z.infer<typeof translationStatusSchema>

export const translationHealthSchema = z.object({
  providers: z.record(
    z.string(),
    z.object({
      configured: z.boolean(),
      freeKeyFormatValid: z.boolean(),
      connectivityVerified: z.boolean(),
      freeVerified: z.boolean(),
      transferAllowed: z.boolean(),
    }),
  ),
  liveDispatchLocked: z.boolean(),
  supportedLanguages: z.array(z.string()),
})

export type TranslationHealth = z.infer<typeof translationHealthSchema>

export const cachedTranslationSchema = z
  .object({
    id: z.string(),
    text: z.string().nullable(),
    sourceLanguage: z.string(),
    targetLanguage: z.string(),
    provider: z.string(),
    model: z.string(),
    status: z.string().default('COMPLETED'),
  })
  .nullable()

export type CachedTranslation = z.infer<typeof cachedTranslationSchema>

export async function phase7Rpc(
  workspaceId: string,
  action: string,
  data: Record<string, Json> = {},
) {
  const { data: result, error } = await getSupabaseClient().rpc('phase7', {
    p_workspace: workspaceId,
    p_action: action,
    p_data: data,
  })
  if (error) throw new Error(error.message || 'Translation operation failed.')
  return result
}

export function useTranslationStatus(workspaceId?: string) {
  return useQuery({
    queryKey: ['translation', workspaceId],
    enabled: !!workspaceId,
    refetchInterval: 30_000,
    retry: false,
    queryFn: async () =>
      translationStatusSchema.parse(await phase7Rpc(workspaceId!, 'status')),
  })
}

export function useTranslationHealth(workspaceId?: string, enabled = true) {
  return useQuery({
    queryKey: ['translation-health', workspaceId],
    enabled: !!workspaceId && enabled,
    retry: false,
    queryFn: async () => {
      const res = await getSupabaseClient().functions.invoke<{ data: unknown }>(
        'translation',
        { body: { health: true } },
      )
      if (res.error || !res.data?.data) {
        throw new Error('Provider health unavailable.')
      }
      return translationHealthSchema.parse(res.data.data)
    },
  })
}

export function humanTranslationError(code: string | null | undefined): string {
  switch (code) {
    case 'QUOTA':
    case 'QUOTA_EXHAUSTED':
      return 'Translation allowance is temporarily exhausted. You can still read original messages and write replies.'
    case 'POLICY_BLOCKED':
      return 'Live translation dispatch is locked pending free-tier billing and data-processing verification. Original text remains available.'
    case 'MISSING_KEY':
      return 'Translation provider credential is not configured on the server. Original text remains available.'
    case 'FREE_PLAN_REQUIRED':
      return 'A verified free-only credential is required. Paid endpoints are blocked.'
    case 'RATE_LIMIT':
      return 'Translation provider rate limit reached. Original text remains available.'
    case 'UNAVAILABLE':
    case 'OUTAGE':
    case 'TIMEOUT':
      return 'Translation is temporarily unavailable. Original text is still available.'
    default:
      return code ? code.toLowerCase().replaceAll('_', ' ') : 'Translation unavailable.'
  }
}
