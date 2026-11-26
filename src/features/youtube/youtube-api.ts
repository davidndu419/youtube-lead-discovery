import { FunctionsHttpError } from '@supabase/supabase-js'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'

import { useAuth } from '@/features/auth/AuthProvider'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { getSupabaseClient } from '@/lib/supabase'

const envelope = z.object({ data: z.unknown() })
const serverError = z.object({
  error: z.object({
    message: z.string(),
    recoveryAction: z.string().optional(),
    correlationId: z.uuid(),
  }),
})

const statusSchema = z.object({
  connection: z
    .object({
      status: z.enum(['INACTIVE', 'CONNECTED', 'REAUTHORIZATION_REQUIRED', 'REVOKED']),
      channelId: z.string(),
      title: z.string().nullable(),
      avatarUrl: z.url().nullable(),
      scopes: z.array(z.string()),
      verifiedAt: z.iso.datetime({ offset: true }).nullable(),
    })
    .nullable(),
  quota: z
    .object({
      recorded: z.number(),
      limit: z.number(),
      remaining: z.number(),
      stopped: z.boolean(),
      resetsAt: z.iso.datetime({ offset: true }),
      day: z.iso.date(),
    })
    .nullable(),
  controls: z.object({
    all: z.boolean(),
    scanning: z.boolean(),
    monitoring: z.boolean(),
    publishing: z.boolean(),
  }),
  capabilities: z.object({
    read: z.boolean(),
    reply: z.boolean(),
    upgradeRequired: z.boolean(),
  }),
})

export async function youtubeAction(
  workspaceId: string,
  action: string,
  fields: Record<string, unknown> = {},
) {
  const result = await getSupabaseClient().functions.invoke<unknown>('youtube', {
    body: { ...fields, workspaceId, action },
  })
  if (
    result.error instanceof FunctionsHttpError &&
    result.error.context instanceof Response
  ) {
    const raw = (await result.error.context.json().catch(() => null)) as unknown
    const parsed = serverError.safeParse(raw)
    if (parsed.success) {
      const { message, recoveryAction, correlationId } = parsed.data.error
      throw new Error(
        [message, recoveryAction, `Reference ${correlationId}.`]
          .filter(Boolean)
          .join(' '),
      )
    }
  }
  if (result.error)
    throw new Error('YouTube connection service is unavailable. Try again later.')
  return envelope.parse(result.data).data
}

export function useYouTubeStatus() {
  const { user } = useAuth()
  const { workspace } = useWorkspace()
  return useQuery({
    queryKey: ['youtube-status', user?.id, workspace?.id],
    enabled: Boolean(user && workspace),
    queryFn: async () =>
      statusSchema.parse(await youtubeAction(workspace?.id ?? '', 'status')),
    refetchInterval: 60_000,
    retry: false,
  })
}

export function googleAuthorizationUrl(value: unknown) {
  const url = new URL(
    z.object({ authorizationUrl: z.url() }).parse(value).authorizationUrl,
  )
  if (
    url.origin !== 'https://accounts.google.com' ||
    url.pathname !== '/o/oauth2/v2/auth'
  ) {
    throw new Error('The Google authorization link is invalid.')
  }
  return url.href
}

export function revocationUnconfirmed(value: unknown) {
  return (
    z
      .object({ revocation: z.enum(['REVOKED', 'NOT_ATTEMPTED', 'UNCONFIRMED']) })
      .parse(value).revocation === 'UNCONFIRMED'
  )
}
