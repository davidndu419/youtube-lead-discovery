import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { youtubeAction } from '@/features/youtube/youtube-api'
export function useCampaignChoices(workspace: { id: string } | null | undefined) {
  return useQuery({
    queryKey: ['setup', workspace?.id],
    enabled: !!workspace,
    queryFn: async () =>
      z
        .object({
          campaigns: z.array(
            z.object({ id: z.string(), name: z.string(), status: z.string() }),
          ),
        })
        .parse(await youtubeAction(workspace!.id, 'campaignList')),
  })
}
