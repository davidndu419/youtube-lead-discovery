import { useYouTubeStatus } from '../youtube/youtube-api'
import { AIControl } from '@/features/ai/AIControl'
import { CommentTranslationBlock } from '@/features/translation/TranslationSettingsPage'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { Link } from 'react-router-dom'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { keywordRequest, reviewSchema, useProfiles } from './keyword-api'

export function CampaignRelevance({
  id,
  modeOnly = false,
  reviewOnly = false,
}: {
  id: string
  modeOnly?: boolean
  reviewOnly?: boolean
}) {
  const { workspace, capabilities } = useWorkspace()
  const channel = useYouTubeStatus()
  const cache = useQueryClient()
  const profiles = useProfiles(workspace?.id)
  const [selected, setSelected] = useState('')
  const [filter, setFilter] = useState('ALL')
  const [offset, setOffset] = useState(0)
  const key = ['campaign-relevance', workspace?.id, id]
  const review = useQuery({
    queryKey: [...key, filter, offset],
    enabled: !!workspace,
    refetchInterval: 15000,
    queryFn: async () =>
      reviewSchema.parse(
        await keywordRequest('campaign_relevance', {
          p_campaign: id,
          p_filter: filter,
          p_offset: offset,
        }),
      ),
  })
  const mutation = useMutation({
    mutationFn: async (action: 'assign' | 'process') => {
      if (action === 'assign') {
        await keywordRequest('assign_keyword_profile', {
          p_campaign: id,
          p_profile: selected,
        })
        return 'Profile version assigned.'
      }
      const { processed, errors } = z
        .object({ processed: z.number(), errors: z.number() })
        .parse(await keywordRequest('reprocess_campaign_comments', { p_campaign: id }))
      return processed + ' processed · ' + errors + ' errors'
    },
    onSuccess: () =>
      Promise.all([
        cache.invalidateQueries({ queryKey: key }),
        cache.invalidateQueries({ queryKey: ['prospects', workspace?.id] }),
      ]),
  })
  const data = review.data
  const summary = data?.summary
  const assigned = profiles.data?.find((p) => p.id === data?.profile)
  const details = useProfiles(workspace?.id, assigned?.id)
  const version = details.data
    ?.find((p) => p.id === assigned?.id)
    ?.versions?.find((v) => v.id === data?.version)
  const [term, search] = useState('')
  const [video, watch] = useState('')
  const [item, open] = useState('')
  const rows = (data?.rows ?? []).filter(
    (r) =>
      (!video || r.video === video) &&
      [r.body, r.author].join(' ').toLocaleLowerCase().includes(term.toLocaleLowerCase()),
  )
  const current = rows.find((r) => r.id === item) ?? rows[0]
  if (modeOnly) return <AIControl campaign={id} />
  return (
    <Card className="space-y-3 p-5">
      <h2 className="text-xl font-semibold">Comment relevance</h2>
      {!reviewOnly && (
        <>
          <details>
            <summary>AI preferences and status</summary>
            <AIControl campaign={id} />
          </details>
          <p className="hint">
            Live qualification is on hold. Rules can be prepared for later use.
            Reprocessing is for isolated synthetic fixtures only.
          </p>
        </>
      )}
      {review.isLoading && <p>Loading relevance results…</p>}
      {(review.error ?? profiles.error ?? details.error) && (
        <p role="alert">Relevance data could not be loaded.</p>
      )}
      {data && (
        <>
          <p>
            {assigned
              ? assigned.name + ' · Version ' + (version?.number ?? '…')
              : 'No keyword profile assigned'}
          </p>
          {!reviewOnly && capabilities.includes('campaigns.manage') && (
            <div className="flex flex-wrap items-center gap-2">
              <label>
                Keyword profile
                <select value={selected} onChange={(e) => setSelected(e.target.value)}>
                  <option value="">Select a published version</option>
                  {profiles.data
                    ?.filter((p) => p.is_active)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · v{p.version_number}
                      </option>
                    ))}
                </select>
              </label>
              <Button
                disabled={!selected || mutation.isPending}
                onClick={() => mutation.mutate('assign')}
              >
                Assign version
              </Button>
              <Button
                disabled={
                  !channel.data ||
                  !!channel.data.connection ||
                  !data.version ||
                  mutation.isPending
                }
                onClick={() => mutation.mutate('process')}
              >
                Reprocess stored comments
              </Button>
              <Link to="/keyword-management">Manage profiles</Link>
            </div>
          )}
          {mutation.data && <p role="status">{mutation.data}</p>}
          {mutation.error && <p role="alert">{mutation.error.message}</p>}
          {summary && (
            <p>
              {summary.observed} associated · {summary.relevant + summary.irrelevant}{' '}
              evaluated · {summary.relevant} relevant · {summary.irrelevant} not relevant
              ·{' '}
              {summary.observed - summary.relevant - summary.irrelevant - summary.errors}{' '}
              unevaluated · {summary.errors} errors
            </p>
          )}
          <label>
            Show comments
            <select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value)
                watch('')
                search('')
                setOffset(0)
              }}
            >
              <option value="ALL">All</option>
              <option value="RELEVANT">Relevant</option>
              <option value="NOT_RELEVANT">Not relevant</option>
            </select>
          </label>
          <div className="tools">
            <input
              type="search"
              aria-label="Search this page"
              placeholder="Search this page"
              value={term}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="Video on this page"
              value={video}
              onChange={(e) => watch(e.target.value)}
            >
              <option value="">All videos on this page</option>
              {[...new Set(data.rows.map((r) => r.video))].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </div>
          {!rows.length && (
            <p>
              No comments in this view. Check the filters or{' '}
              <Link to="/help#example">try the synthetic example</Link>.
            </p>
          )}
          <div className={reviewOnly && current ? 'review' : ''}>
            {reviewOnly && current && (
              <div className="listpane">
                {rows.map((r) => (
                  <button
                    className="entry"
                    key={r.id}
                    aria-pressed={current.id === r.id}
                    onClick={() => open(r.id)}
                  >
                    <strong>{r.author ?? 'Unknown author'}</strong>
                    <span dir="auto">{r.body.slice(0, 120)}</span>
                  </button>
                ))}
              </div>
            )}
            {(reviewOnly ? rows.filter((r) => r.id === current?.id) : rows).map((r) => (
              <article className="space-y-1 border-t py-3" key={r.id}>
                <p>
                  {r.author ?? 'Unknown author'} · Video {r.video}
                  {r.source === 'legacy_page' && ' · From stored campaign video'}
                </p>
                <a
                  href={'https://www.youtube.com/watch?v=' + encodeURIComponent(r.video)}
                >
                  View video on YouTube
                </a>
                {r.comment_id ? (
                  <CommentTranslationBlock
                    entityType="comment"
                    entityId={r.comment_id}
                    originalText={r.body}
                    languageCode={r.language_code}
                    detectionSource={r.language_detection_source}
                    cachedTranslation={r.translation}
                    preferredLanguage={data.preferredLanguage}
                    translationEnabled={data.translationEnabled}
                  />
                ) : (
                  <blockquote dir="auto">{r.body}</blockquote>
                )}
                <p>
                  {r.decision_source} {r.ai_reason && 'AI explanation · ' + r.ai_reason}
                </p>
                <strong>
                  {{
                    RELEVANT: 'Relevant',
                    NOT_RELEVANT: 'Not relevant',
                    EVALUATION_ERROR: 'Evaluation error',
                    PENDING: 'Unevaluated',
                  }[r.result] ?? 'Unevaluated'}
                </strong>
                {r.explanation && (
                  <>
                    <p>
                      {r.profile} · Version {r.version_number} · Manual score {r.score} ·
                      Threshold {r.threshold}
                    </p>
                    <p>{r.explanation.reason}</p>
                    <ul>
                      {r.explanation.keywords.map((k) => (
                        <li key={k.phrase}>
                          {k.kind === 'POSITIVE'
                            ? 'Positive phrase'
                            : k.hard
                              ? 'Hard exclusion'
                              : 'Exclusion'}{' '}
                          “{k.phrase}” ({k.weight})
                        </li>
                      ))}
                      {r.explanation.rules.map((rule) => (
                        <li key={rule.signal}>Question mark ({rule.weight})</li>
                      ))}
                    </ul>
                  </>
                )}
              </article>
            ))}
          </div>
          {reviewOnly && current && (
            <Link to={'/potential-engagements?campaign=' + id}>
              Review campaign engagements →
            </Link>
          )}
          {offset > 0 && (
            <Button
              onClick={() => {
                watch('')
                search('')
                setOffset(offset - 50)
              }}
            >
              Previous comments
            </Button>
          )}
          {data.rows.length === 50 && (
            <Button
              onClick={() => {
                watch('')
                search('')
                setOffset(offset + 50)
              }}
            >
              Next comments
            </Button>
          )}
        </>
      )}
    </Card>
  )
}
