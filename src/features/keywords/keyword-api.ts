import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { getSupabaseClient } from '@/lib/supabase'
import { cachedTranslationSchema } from '@/features/translation/translation-api'
import type { Database } from '@/types/database.generated'

const entry = z.object({
  phrase: z.string(),
  kind: z.enum(['POSITIVE', 'EXCLUSION']),
  weight: z.number(),
  mode: z.enum(['PHRASE', 'EXACT']),
  enabled: z.boolean(),
  hard: z.boolean(),
})
export type Entry = z.infer<typeof entry>
const version = z.object({
  id: z.string(),
  number: z.number(),
  created: z.string(),
  activated: z.string().nullable(),
  entries: z.array(entry),
  threshold: z.number(),
  questionWeight: z.number(),
  questionEnabled: z.boolean(),
})
export type Version = z.infer<typeof version>
const profile = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  updated_at: z.string(),
  is_active: z.boolean(),
  current_version_id: z.string().nullable(),
  version_number: z.number().nullable(),
  positives: z.number(),
  exclusions: z.number(),
  versions: z.array(version).nullable(),
})
export type Profile = z.infer<typeof profile>
export const reviewSchema = z.object({
  version: z.string().nullable(),
  profile: z.string().nullable(),
  preferredLanguage: z.string().default('en'),
  translationEnabled: z.boolean().default(false),
  summary: z.object({
    observed: z.number(),
    relevant: z.number(),
    irrelevant: z.number(),
    errors: z.number(),
  }),
  rows: z.array(
    z.object({
      id: z.string(),
      comment_id: z.string().optional(),
      body: z.string(),
      author: z.string().nullable(),
      source: z.string(),
      video: z.string(),
      result: z.string(),
      decision_source: z.string().optional(),
      ai_reason: z.string().nullish(),
      language_code: z.string().nullish(),
      detected_language_code: z.string().nullish(),
      language_detection_source: z.string().nullish(),
      language_override: z.string().nullish(),
      translation: cachedTranslationSchema.optional(),
      profile: z.string().nullable(),
      version_number: z.number().nullable(),
      score: z.number().nullable(),
      threshold: z.number().nullable(),
      explanation: z
        .object({
          reason: z.string(),
          keywords: z.array(
            z.object({
              phrase: z.string(),
              kind: z.string(),
              weight: z.number(),
              hard: z.boolean(),
            }),
          ),
          rules: z.array(z.object({ signal: z.string(), weight: z.number() })),
        })
        .nullable(),
    }),
  ),
})
type Functions = Database['public']['Functions']
type KeywordFunction =
  | 'keyword_catalog'
  | 'save_keyword_draft'
  | 'archive_keyword_profile'
  | 'activate_keyword_version'
  | 'assign_keyword_profile'
  | 'reprocess_campaign_comments'
  | 'campaign_relevance'
export async function keywordRequest<K extends KeywordFunction>(
  name: K,
  args: Functions[K]['Args'],
) {
  const client = getSupabaseClient()
  const { data, error } = await client.rpc(name, args)
  if (error) {
    if (error.code === '23505')
      throw new Error('A profile name or normalized keyword is duplicated.')
    if (error.code === '42501')
      throw new Error('Your workspace role does not allow this action.')
    if (error.message === 'Add an enabled positive keyword before activation')
      throw new Error(error.message)
    throw new Error(
      'The keyword request failed. Refresh the page and check the configuration.',
    )
  }
  return data
}
export function useProfiles(workspace?: string, id?: string) {
  return useQuery({
    queryKey: ['keyword-profiles', workspace, id],
    enabled: !!workspace,
    queryFn: async () =>
      z.array(profile).parse(
        await keywordRequest('keyword_catalog', {
          p_workspace: workspace!,
          p_profile: id,
        }),
      ),
  })
}
