import { useCampaignChoices } from '../campaigns/useCampaignChoices'
import { useDebounced } from '@/lib/useDebounced'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { AIControl } from '@/features/ai/AIControl'
import {
  cachedTranslationSchema,
  useTranslationStatus,
} from '@/features/translation/translation-api'
import { CommentTranslationBlock } from '@/features/translation/TranslationSettingsPage'
import { getSupabaseClient } from '@/lib/supabase'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { youtubeAction } from '@/features/youtube/youtube-api'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { OutreachHistory, ReplyComposer } from '@/features/conversations/Inbox'
import type { Database } from '@/types/database.generated'

type Args = Database['public']['Functions']['prospect_page']['Args']
type Kind = 'people' | 'candidates'
const nullable = z.string().nullable()
const history = z.object({
  last_engaged: nullable,
  conversation: z.boolean().nullable(),
  active_conversation: z.boolean().nullable(),
})
const person = history.extend({
  id: z.string(),
  youtube_channel_id: z.string(),
  display_name: nullable,
  channel_title: nullable,
  youtube_handle: nullable,
  avatar_url: nullable,
  description: nullable,
  country: nullable,
  first_discovered_at: z.string(),
  last_discovered_at: z.string(),
  profile_last_refreshed_at: nullable,
  campaigns: z.number(),
  discoveries: z.number(),
  last_engaged_campaign: nullable,
})
const explanation = z
  .object({
    reason: z.string(),
    keywords: z.array(
      z.object({ phrase: z.string(), kind: z.string(), hard: z.boolean() }),
    ),
  })
  .nullable()
const candidate = history.extend({
  id: z.string(),
  person_id: nullable,
  campaign_id: z.string(),
  campaign: z.string(),
  video: z.string(),
  video_title: nullable,
  author: nullable,
  original_author: nullable,
  body: nullable,
  result: z.string(),
  score: z.number().nullable(),
  threshold: z.number().nullable(),
  explanation,
  profile: nullable,
  version_number: z.number().nullable(),
  rule_version: z.number().nullable(),
  qualified_at: z.string(),
  status: z.string(),
  previously_discovered: z.boolean(),
  campaigns: z.number().nullable(),
  discoveries: z.number().nullable(),
  first_discovered_at: nullable,
  last_discovered_at: nullable,
  discovery_version: z.number().nullable(),
  discovery_rule: z.number().nullable(),
  discovery_score: z.number().nullable(),
  discovery_threshold: z.number().nullable(),
  discovery_explanation: explanation,
  campaign_engagement_status: nullable,
  comment_id: z.string().optional(),
  language_code: nullable.optional(),
  detected_language_code: nullable.optional(),
  language_detection_source: nullable.optional(),
  language_override: nullable.optional(),
  translation: cachedTranslationSchema.optional(),
  expected_prospect_language: nullable.optional(),
  preferred_reply_language: nullable.optional(),
})
const summary = z.object({
  people: z.number(),
  candidates: z.number(),
  unresolved: z.number(),
  known: z.number(),
  relevant: z.number(),
})
const labels: Record<string, string> = {
  PENDING_REVIEW: 'New',
  REVIEWED: 'Reviewed',
  DISMISSED: 'Dismissed',
  known: 'Previously discovered',
  resolved: 'Resolved identity',
  unresolved: 'Identity unavailable',
  engaged: 'Previously engaged',
  never: 'Never engaged',
}
const date = (value: string) =>
  new Date(value).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
function engagement(row: z.infer<typeof history>) {
  if (row.active_conversation) return 'Active conversation'
  if (row.conversation) return 'Conversation exists'
  return row.last_engaged ? 'Previously engaged' : 'Never engaged'
}

function useProspects<T>(schema: z.ZodType<T>, args: Omit<Args, 'p_workspace'>) {
  const { workspace } = useWorkspace()
  return useQuery({
    queryKey: ['prospects', workspace?.id, args],
    enabled: !!workspace,
    queryFn: async () => {
      const { data, error } = await getSupabaseClient().rpc('prospect_page', {
        ...args,
        p_workspace: workspace!.id,
      })
      if (error) throw new Error('Unable to load prospect history.')
      return schema.parse(data)
    },
  })
}

export function ProspectSummary({ campaign }: { campaign: string }) {
  const q = useProspects(summary, { p_kind: 'summary', p_campaign: campaign })
  return (
    <Card className="space-y-3 p-5">
      <h2 className="text-xl font-semibold">Prospect history</h2>
      {q.data && (
        <p>
          {q.data.people} unique people · {q.data.candidates} candidates ·{' '}
          {q.data.relevant} relevant comments · {q.data.known} previously discovered ·{' '}
          {q.data.unresolved} unresolved authors
        </p>
      )}
      {q.error && (
        <p role="alert">
          Records could not load. <Button onClick={() => void q.refetch()}>Retry</Button>
        </p>
      )}
      <nav aria-label="Campaign prospects" className="flex flex-wrap gap-4 text-blue-700">
        <a href="#relevant-comments">Relevant comments</a>
        <Link to={'/people?campaign=' + campaign}>People in campaign</Link>
        <Link to={'/potential-engagements?campaign=' + campaign}>
          Potential engagements in campaign
        </Link>
      </nav>
    </Card>
  )
}

function Dates({ first, last }: { first: string; last: string }) {
  return (
    <p>
      First discovered {date(first)} · Last observed {date(last)}
    </p>
  )
}
function Identity({ row, detail }: { row: z.infer<typeof person>; detail: boolean }) {
  return (
    <Card className="space-y-2 p-5">
      {row.avatar_url && (
        <img className="size-12 rounded-full" src={row.avatar_url} alt="" />
      )}
      <h2 className="text-lg font-semibold">
        <Link to={'/people/' + row.id}>
          {row.channel_title ?? row.display_name ?? row.youtube_channel_id}
        </Link>
      </h2>
      <p>
        {row.youtube_handle} {row.campaigns} campaigns · {row.discoveries} discoveries ·{' '}
        {engagement(row)}
      </p>
      <Dates first={row.first_discovered_at} last={row.last_discovered_at} />
      {detail && (
        <>
          <a
            className="text-blue-700"
            href={'https://www.youtube.com/channel/' + row.youtube_channel_id}
          >
            {row.youtube_channel_id}
          </a>
          <p>
            {row.description} {row.country}
          </p>
          <p>
            {row.profile_last_refreshed_at
              ? 'Channel profile refreshed ' + date(row.profile_last_refreshed_at)
              : 'Identity observed on a public comment'}
          </p>
          {row.last_engaged && (
            <p>
              Last engaged {date(row.last_engaged)}{' '}
              {row.last_engaged_campaign && (
                <Link to={'/campaigns/' + row.last_engaged_campaign}>View campaign</Link>
              )}
            </p>
          )}
          <ProspectAction personId={row.id} />
        </>
      )}
    </Card>
  )
}
function Evidence({ value }: { value: z.infer<typeof explanation> }) {
  if (!value) return null
  return (
    <>
      <p>{value.reason}</p>
      <ul>
        {value.keywords.map((k) => (
          <li key={k.kind + k.phrase}>
            {k.kind === 'POSITIVE'
              ? 'Positive keyword'
              : k.hard
                ? 'Hard exclusion'
                : 'Exclusion'}{' '}
            · {k.phrase}
          </li>
        ))}
      </ul>
    </>
  )
}
function Opportunity({
  row,
  detail = false,
  preferredLanguage = 'en',
  translationEnabled = false,
}: {
  row: z.infer<typeof candidate>
  detail?: boolean
  preferredLanguage?: string
  translationEnabled?: boolean
}) {
  return (
    <Card className="space-y-2 p-5">
      <h2 className="font-semibold">
        <Link to={'/potential-engagements/' + row.id}>
          {row.author ?? 'Comment author'}
        </Link>
      </h2>
      <p>
        {row.person_id ? (
          <Link className="text-blue-700" to={'/people/' + row.person_id}>
            View person
          </Link>
        ) : (
          'Author identity unavailable'
        )}{' '}
        · {labels[row.status] ?? 'Pending review'} · {date(row.qualified_at)}
      </p>
      <span className="eyebrow">Source comment</span>
      {row.body && row.comment_id ? (
        <CommentTranslationBlock
          entityType="comment"
          entityId={row.comment_id}
          originalText={detail ? row.body : row.body.slice(0, 240)}
          languageCode={row.language_code}
          detectionSource={row.language_detection_source}
          cachedTranslation={row.translation}
          preferredLanguage={preferredLanguage}
          translationEnabled={translationEnabled}
        />
      ) : (
        <blockquote
          dir="auto"
          className="border-l-2 pl-3 break-words whitespace-pre-wrap"
        >
          {row.body
            ? detail
              ? row.body
              : row.body.slice(0, 240)
            : 'Source text unavailable'}
        </blockquote>
      )}
      <p>
        <Link to={'/campaigns/' + row.campaign_id}>{row.campaign}</Link> ·{' '}
        <a href={'https://www.youtube.com/watch?v=' + encodeURIComponent(row.video)}>
          {row.video_title ?? row.video}
        </a>
      </p>
      <p>
        {row.result === 'RELEVANT'
          ? 'Relevant'
          : row.result === 'NOT_RELEVANT'
            ? 'No longer qualifying'
            : 'Evaluation unavailable'}{' '}
        · Score {row.score ?? 'unavailable'} · Threshold {row.threshold ?? 'unavailable'}
      </p>
      <details>
        <summary>Why this decision was recorded</summary>
        <Evidence value={row.explanation} />
      </details>
      {row.person_id ? (
        <>
          <p>
            {row.previously_discovered
              ? 'Previously discovered'
              : 'New person at discovery'}{' '}
            · {row.campaigns} campaigns · {row.discoveries} discoveries ·{' '}
            {engagement(row)}
          </p>
          {row.first_discovered_at && row.last_discovered_at && (
            <Dates first={row.first_discovered_at} last={row.last_discovered_at} />
          )}
        </>
      ) : (
        <p>Person history unavailable</p>
      )}
      {detail ? (
        <>
          <p>
            {row.profile} · Profile version {row.version_number} · Rule version{' '}
            {row.rule_version}
          </p>
          <details>
            <summary>First qualifying evaluation</summary>
            {row.original_author && <p>Observed author · {row.original_author}</p>}
            <p>
              Profile version {row.discovery_version} · Rule version {row.discovery_rule}{' '}
              · Score {row.discovery_score} of threshold {row.discovery_threshold}
            </p>
            <Evidence value={row.discovery_explanation} />
          </details>
          {row.campaign_engagement_status && (
            <p>
              Campaign status ·{' '}
              {row.campaign_engagement_status.toLowerCase().replaceAll('_', ' ')}
            </p>
          )}
          <ProspectAction candidateId={row.id} status={row.status} />
        </>
      ) : (
        <Link className="text-blue-700" to={'/potential-engagements/' + row.id}>
          Review candidate
        </Link>
      )}
    </Card>
  )
}
function ProspectAction({
  personId,
  candidateId,
  status,
}: {
  personId?: string
  candidateId?: string
  status?: string
}) {
  const { workspace, capabilities } = useWorkspace()
  const cache = useQueryClient()
  const mutation = useMutation({
    mutationFn: async (action: string) => {
      if (!workspace) throw new Error('Workspace unavailable')
      if (personId) {
        const res = z
          .object({ refreshed: z.boolean() })
          .parse(await youtubeAction(workspace.id, 'refreshPerson', { id: personId }))
        return res.refreshed
          ? 'Channel profile refreshed.'
          : 'Profile fresh or refresh recently requested.'
      }
      if (candidateId) {
        const res = await getSupabaseClient().rpc('review_prospect', {
          p_workspace: workspace.id,
          p_id: candidateId,
          p_status: action,
        })
        if (res.error) throw new Error('Review could not be saved.')
        return 'Review saved.'
      }
      const res = await getSupabaseClient().rpc('backfill_prospects', {
        p_workspace: workspace.id,
      })
      if (res.error) throw new Error('Historical backfill failed.')
      const report = z
        .object({ processed: z.number(), candidatesCreated: z.number() })
        .parse(res.data)
      return (
        report.processed +
        ' stored qualifications processed · ' +
        report.candidatesCreated +
        ' candidates created.'
      )
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: ['prospects', workspace?.id] }),
  })
  if (!capabilities.includes('campaigns.manage')) return null
  const reviewActions: [string, string][] = [
    ['REVIEWED', 'Mark reviewed'],
    ['DISMISSED', 'Dismiss'],
    ['PENDING_REVIEW', 'Restore to new'],
  ]
  const actions: [string, string][] = personId
    ? [['refresh', 'Refresh channel profile']]
    : candidateId
      ? reviewActions.filter(
          ([key]) =>
            key !== status && (key !== 'PENDING_REVIEW' || status === 'DISMISSED'),
        )
      : [['backfill', 'Backfill stored qualifications']]
  return (
    <div className="flex flex-wrap items-center gap-2">
      {actions.map(([key, title]) => (
        <Button
          key={key}
          variant="secondary"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate(key)}
        >
          {title}
        </Button>
      ))}
      {mutation.data && <p role="status">{mutation.data}</p>}
      {mutation.error && <p role="alert">{mutation.error.message}</p>}
    </div>
  )
}
function Pages({
  offset,
  set,
  size,
}: {
  offset: number
  set: (v: number) => void
  size: number
}) {
  return (
    <nav aria-label="Result pages" className="flex gap-2">
      {offset > 0 && <Button onClick={() => set(offset - 25)}>Previous page</Button>}
      {size === 25 && <Button onClick={() => set(offset + 25)}>Next page</Button>}
    </nav>
  )
}
function Related({
  personId,
  campaign,
  exclude,
  preferredLanguage,
  translationEnabled,
}: {
  personId: string
  campaign?: string
  exclude?: string
  preferredLanguage: string
  translationEnabled: boolean
}) {
  const [offset, set] = useState(0)
  const q = useProspects(z.array(candidate), {
    p_kind: 'candidates',
    p_person: personId,
    p_campaign: campaign,
    p_offset: offset,
  })
  const rows = q.data?.filter((r) => r.id !== exclude)
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold">
        {exclude ? 'Related campaign comments' : 'Campaigns and discovery history'}
      </h2>
      {q.error && <p role="alert">{q.error.message}</p>}
      {rows?.map((row) => (
        <Opportunity
          key={row.id}
          row={row}
          preferredLanguage={preferredLanguage}
          translationEnabled={translationEnabled}
        />
      ))}
      {rows?.length === 0 && <p>No further discoveries on this page.</p>}
      <Pages offset={offset} set={set} size={q.data?.length ?? 0} />
    </section>
  )
}
export function ProspectDirectory({ kind }: { kind: Kind }) {
  const { id } = useParams()
  const { workspace } = useWorkspace()
  const tStatus = useTranslationStatus(workspace?.id)
  const preferredLanguage = tStatus.data?.preferredLanguage ?? 'en'
  const translationEnabled = Boolean(tStatus.data?.enabled && !tStatus.data?.paused)
  const [params, setParams] = useSearchParams()
  const people = kind === 'people'
  const choices = useCampaignChoices(id ? null : workspace)
  const campaign = params.get('campaign') ?? undefined
  const filter = params.get('filter') ?? ''
  const search = (params.get('q') ?? '').slice(0, 120)
  const requested = Number(params.get('offset'))
  const offset =
    Number.isInteger(requested) && requested >= 0 && requested <= 2147483647
      ? requested
      : 0
  function change(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.delete('offset')
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const args = {
    p_kind: kind,
    p_campaign: campaign,
    p_filter: filter,
    p_search: useDebounced(search),
    p_offset: offset,
    p_person: people ? id : undefined,
    p_candidate: people ? undefined : id,
  }
  const q = useProspects<z.infer<typeof candidate>[] | z.infer<typeof person>[]>(
    people ? z.array(person) : z.array(candidate),
    args,
  )
  const title = people
    ? id
      ? 'Person details'
      : 'People'
    : id
      ? 'Review potential engagement'
      : 'Potential Engagements'
  return (
    <section className="max-w-5xl space-y-4">
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="hint">
        {people
          ? 'Review existing channel records and earlier conversations. Names alone never establish identity.'
          : 'Check the original comment, review earlier replies and decide whether to draft a public response.'}
      </p>
      <p className="notice">
        New qualification and profiling are restricted. Only available workspace records
        are shown.
      </p>
      {id ? (
        <Link
          className="text-blue-700"
          to={people ? '/people' : '/potential-engagements'}
        >
          {people ? 'All people' : 'All potential engagements'}
        </Link>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <label>
            Campaign
            <select
              value={campaign ?? ''}
              className="block max-w-full"
              onChange={(e) => change('campaign', e.target.value)}
            >
              <option value="">All campaigns</option>
              {choices.data?.campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {people && (
            <label>
              Search people
              <input
                className="block rounded border p-2"
                maxLength={120}
                value={search}
                onChange={(e) => change('q', e.target.value)}
              />
            </label>
          )}
          <label>
            Filter
            <select
              className="block rounded border p-2"
              value={filter}
              onChange={(e) => change('filter', e.target.value)}
            >
              <option value="">All</option>
              {(people ? ['engaged', 'never'] : Object.keys(labels)).map((key) => (
                <option key={key} value={key}>
                  {labels[key]}
                </option>
              ))}
            </select>
          </label>
          {campaign && (
            <button onClick={() => change('campaign', '')}>Clear campaign filter</button>
          )}
          {!people && <ProspectAction />}
        </div>
      )}
      {q.isLoading && <p role="status">Loading…</p>}
      {q.error && <p role="alert">{q.error.message}</p>}
      {q.data?.length === 0 && (
        <p>
          {id
            ? 'Record unavailable.'
            : filter || search || campaign || offset
              ? 'No matching records on this page.'
              : people
                ? 'No people discovered yet. Relevant comments with a known YouTube channel will appear here.'
                : 'No potential engagements yet. Relevant campaign comments will appear here.'}
        </p>
      )}
      {q.data?.map((row) =>
        'youtube_channel_id' in row ? (
          <div key={row.id} className="space-y-4">
            <Identity row={row} detail={!!id} />
            {id && row.last_engaged && <OutreachHistory id={id} />}
            {id && (
              <Related
                personId={id}
                preferredLanguage={preferredLanguage}
                translationEnabled={translationEnabled}
              />
            )}
          </div>
        ) : (
          <div key={row.id} className="space-y-4">
            <Opportunity
              row={row}
              detail={!!id}
              preferredLanguage={preferredLanguage}
              translationEnabled={translationEnabled}
            />
            {id && (
              <details className="panel">
                <summary>AI assistance · live processing locked</summary>
                <AIControl candidate={id} />
              </details>
            )}
            {id && row.last_engaged && row.person_id && (
              <OutreachHistory id={row.person_id} />
            )}
            {id &&
              row.status === 'REVIEWED' &&
              row.result === 'RELEVANT' &&
              row.person_id &&
              !row.active_conversation && (
                <ReplyComposer
                  destination={
                    row.campaign +
                    ' · Video ' +
                    row.video +
                    ' · ' +
                    (row.author ?? 'Comment author')
                  }
                  id={id}
                  prior={!!row.last_engaged}
                  suggestedLanguage={
                    row.preferred_reply_language ??
                    (row.language_code && row.language_code !== 'und'
                      ? row.language_code
                      : row.expected_prospect_language)
                  }
                />
              )}
            {id && row.person_id && (
              <Related
                personId={row.person_id}
                campaign={row.campaign_id}
                exclude={id}
                preferredLanguage={preferredLanguage}
                translationEnabled={translationEnabled}
              />
            )}
          </div>
        ),
      )}
      {!id && (
        <Pages
          offset={offset}
          set={(v) => change('offset', String(v))}
          size={q.data?.length ?? 0}
        />
      )}
    </section>
  )
}
