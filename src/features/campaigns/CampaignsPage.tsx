import { Activity } from '@/features/settings/Operations'
import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { CampaignRelevance } from '@/features/keywords/CampaignRelevance'
import { ProspectSummary } from '@/features/prospects/ProspectDirectory'
import {
  languageLabel,
  phase7Rpc,
  SUPPORTED_LANGUAGES,
} from '@/features/translation/translation-api'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { youtubeAction, useYouTubeStatus } from '@/features/youtube/youtube-api'

const date = z.string().nullable()
const campaign = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  scan_mode: z.enum(['ONE_TIME', 'CONTINUOUS']),
  monitoring_interval_minutes: z.number().nullable(),
  created_at: z.string(),
  last_scan_at: date,
  next_scan_at: date,
  expected_prospect_language: z.string().nullable().optional(),
  preferred_reply_language: z.string().nullable().optional(),
  auto_translate_incoming: z.boolean().nullable().optional(),
  auto_detect_language: z.boolean().optional(),
})
const video = z.object({
  id: z.uuid(),
  campaign_id: z.uuid(),
  youtube_video_id: z.string(),
  video_url: z.string(),
  video_title: z.string().nullable(),
  video_channel_id: z.string().nullable(),
  video_channel_title: z.string().nullable(),
  thumbnail_url: z.string().nullable(),
  scan_status: z.string(),
  comments_fetched: z.number(),
  new_comments_inserted: z.number(),
  deactivated_at: date,
  last_scan_at: date,
  next_scan_at: date,
  last_error_code: z.string().nullable(),
})
const job = z.object({
  id: z.uuid(),
  youtube_video_id: z.string(),
  created_at: z.string(),
  status: z.string(),
  last_error_code: z.string().nullable(),
  correlation_id: z.string(),
})
const response = z.object({
  campaigns: z.array(campaign),
  videos: z.array(video),
  jobs: z.array(job),
})
type Campaign = z.infer<typeof campaign>
type Operation =
  'create' | 'edit' | 'add' | 'remove' | 'start' | 'pause' | 'resume' | 'stop' | 'scanNow'
interface Action {
  operation: Operation
  id: string
  input?: Record<string, unknown>
}
const labels: Record<string, string> = {
  ONE_TIME: 'One-time scan',
  CONTINUOUS: 'Continuous monitoring',
  PAGE_LIMIT: 'Scan stopped at configured page limit',
  LEASED: 'Worker assigned',
  PARTIAL: 'Partially scanned',
  COMMENTS_DISABLED: 'Comments are disabled',
  LEASE_EXPIRED: 'Worker lease expired',
  WORKLOAD_PAUSED: 'Scanning globally paused',
  DEFERRED: 'Deferred for retry',
}
function label(value: string) {
  return (
    labels[value] ?? value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ')
  )
}
function time(value: string | null) {
  return value ? new Date(value).toLocaleString() : '—'
}
const presets = [15, 30, 60, 180, 360, 720, 1440]
function CampaignForm({
  existing,
  save,
  busy,
}: {
  existing?: Campaign
  save: (input: Record<string, unknown>) => void
  busy: boolean
}) {
  const [name, rename] = useState(existing?.name ?? '')
  const [minutes, changeMinutes] = useState(
    String(existing?.monitoring_interval_minutes ?? 60),
  )
  const [mode, setMode] = useState(existing?.scan_mode ?? 'CONTINUOUS')
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const values = new FormData(e.currentTarget)
    const name = values.get('name')
    if (typeof name !== 'string') return
    save({
      name: name.trim(),
      description: values.get('description'),
      mode,
      interval: mode === 'CONTINUOUS' ? Number(values.get('interval')) : null,
    })
  }
  return (
    <form className="grid max-w-xl gap-4" onSubmit={submit}>
      <label>
        Campaign name
        <input
          name="name"
          required
          maxLength={160}
          pattern=".*\S.*"
          value={name}
          onChange={(e) => rename(e.target.value)}
        />
      </label>
      <label>
        Description (optional)
        <textarea
          name="description"
          maxLength={1200}
          defaultValue={existing?.description ?? ''}
        />
      </label>
      {!existing && (
        <label>
          Scan mode
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as Campaign['scan_mode'])}
          >
            <option value="CONTINUOUS">Continuous monitoring</option>
            <option value="ONE_TIME">One-time scan</option>
          </select>
        </label>
      )}
      {mode === 'CONTINUOUS' && (
        <label>
          Monitoring interval (minutes)
          <input
            type="number"
            name="interval"
            list="campaign-intervals"
            min={15}
            max={10080}
            required
            value={minutes}
            onChange={(e) => changeMinutes(e.target.value)}
          />
          <datalist id="campaign-intervals">
            {presets.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
      )}
      {!existing && (
        <div className="rounded-lg bg-indigo-50 p-4">
          <strong>{name.trim() || 'Untitled campaign'}</strong>
          <p>
            {mode === 'CONTINUOUS' ? 'Monitor every ' + minutes + ' minutes' : 'One scan'}{' '}
            · Manual rules by default
          </p>
          <p className="hint">
            Save a draft first. Next, add videos and choose rules. Nothing will scan or
            publish.
          </p>
        </div>
      )}
      <Button disabled={busy}>{existing ? 'Save changes' : 'Create draft'}</Button>
    </form>
  )
}

function CampaignLanguageSettings({
  campaign: c,
  workspaceId,
  canManage,
}: {
  campaign: Campaign
  workspaceId: string
  canManage: boolean
}) {
  const cache = useQueryClient()
  const [expectedLang, setExpectedLang] = useState(c.expected_prospect_language ?? '')
  const [replyLang, setReplyLang] = useState(c.preferred_reply_language ?? '')
  const [autoIncoming, setAutoIncoming] = useState(
    c.auto_translate_incoming === null || c.auto_translate_incoming === undefined
      ? 'inherit'
      : c.auto_translate_incoming
        ? 'yes'
        : 'no',
  )
  const [autoDetect, setAutoDetect] = useState(c.auto_detect_language ?? true)

  const saveLang = useMutation({
    mutationFn: () =>
      phase7Rpc(workspaceId, 'campaignLanguage', {
        campaign: c.id,
        expectedProspectLanguage: expectedLang || null,
        preferredReplyLanguage: replyLang || null,
        autoTranslateIncoming: autoIncoming === 'inherit' ? null : autoIncoming === 'yes',
        autoDetectLanguage: autoDetect,
      }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['campaigns', workspaceId] }),
  })

  return (
    <Card className="space-y-3 p-5">
      <h2 className="text-xl font-semibold">Campaign language preferences</h2>
      <p className="text-sm text-slate-600">
        Expected prospect language:{' '}
        {languageLabel(c.expected_prospect_language) === 'Undetermined'
          ? 'Mixed / any'
          : languageLabel(c.expected_prospect_language)}{' '}
        · Outgoing reply preference:{' '}
        {c.preferred_reply_language
          ? languageLabel(c.preferred_reply_language)
          : 'Detect per thread'}
      </p>
      {canManage && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            Expected prospect language
            <select
              className="mt-1 block w-full rounded border bg-white p-2"
              value={expectedLang}
              onChange={(e) => setExpectedLang(e.target.value)}
            >
              <option value="">Mixed / any language</option>
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} ({l.code})
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Preferred outgoing reply language
            <select
              className="mt-1 block w-full rounded border bg-white p-2"
              value={replyLang}
              onChange={(e) => setReplyLang(e.target.value)}
            >
              <option value="">Auto (match prospect or ask)</option>
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} ({l.code})
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Incoming translation
            <select
              className="mt-1 block w-full rounded border bg-white p-2"
              value={autoIncoming}
              onChange={(e) => setAutoIncoming(e.target.value)}
            >
              <option value="inherit">Inherit workspace preference</option>
              <option value="yes">Auto-translate qualified/inbound messages</option>
              <option value="no">Manual translate only</option>
            </select>
          </label>
          <label className="flex items-center gap-2 self-end text-sm">
            <input
              type="checkbox"
              checked={autoDetect}
              onChange={(e) => setAutoDetect(e.target.checked)}
            />{' '}
            Detect source language on ingestion
          </label>
          <div className="flex items-center gap-3 sm:col-span-2">
            <Button
              type="button"
              disabled={saveLang.isPending}
              onClick={() => saveLang.mutate()}
            >
              Save language preferences
            </Button>
            {saveLang.isSuccess && <span role="status">Language preferences saved.</span>}
            {saveLang.error && <span role="alert">{saveLang.error.message}</span>}
          </div>
        </div>
      )}
    </Card>
  )
}

export function CampaignsPage({ create = false }: { create?: boolean }) {
  const { id } = useParams()
  const { workspace, capabilities } = useWorkspace()
  const [params, setParams] = useSearchParams()
  const [search, find] = useState('')
  const [filter, choose] = useState('')
  const [sort, order] = useState('recent')
  const [page, go] = useState(0)
  const stage = params.get('setup')
  const step = create
    ? 0
    : stage === 'videos'
      ? 1
      : stage === 'rules'
        ? 2
        : stage === 'mode'
          ? 3
          : 4
  const guided = create || !!stage
  function jump(i: number) {
    setParams(i === 0 ? {} : { setup: ['', 'videos', 'rules', 'mode', 'review'][i]! })
    window.scrollTo(0, 0)
  }
  const manage = capabilities.includes('campaigns.manage')
  const nav = useNavigate()
  const cache = useQueryClient()
  const [draftId, setDraftId] = useState(() => crypto.randomUUID())
  const [url, setUrl] = useState('')
  const status = useYouTubeStatus()
  const key = ['campaigns', workspace?.id]
  const query = useQuery({
    queryKey: [...key, id ?? 'list'],
    enabled: !!workspace && !create,
    queryFn: async () =>
      response.parse(
        await youtubeAction(workspace!.id, id ? 'campaignDetail' : 'campaignList', {
          id,
        }),
      ),
    refetchInterval: 15000,
  })
  const mutation = useMutation({
    mutationFn: (a: Action) => youtubeAction(workspace!.id, 'campaignAction', { ...a }),
    onSuccess: async (_, a) => {
      if (a.operation === 'create') {
        setDraftId(crypto.randomUUID())
        await cache.invalidateQueries({ queryKey: ['setup'] })
        await nav('/campaigns/' + a.id + '?setup=videos')
      }
      if (a.operation === 'add') setUrl('')
      await cache.invalidateQueries({ queryKey: key })
    },
  })
  const act = (operation: Operation, target: string, input?: Record<string, unknown>) =>
    mutation.mutate({ operation, id: target, input })
  const busy = mutation.isPending
  const restricted = status.data?.connection?.status === 'CONNECTED'
  const paused =
    restricted ||
    status.data?.controls.all === true ||
    status.data?.controls.scanning === true
  function controls(c: Campaign) {
    if (!manage) return null
    const action = (op: Operation, text: string, disabled = false) => (
      <Button
        variant={op === 'start' ? 'primary' : 'secondary'}
        className={op === 'stop' ? 'text-red-700' : ''}
        disabled={busy || disabled}
        onClick={() => {
          if (
            op !== 'stop' ||
            window.confirm(
              'Stop this campaign permanently? Its scan history will remain available.',
            )
          )
            act(op, c.id)
        }}
      >
        {text}
      </Button>
    )
    return (
      <div className="flex flex-wrap gap-2">
        {c.status === 'DRAFT' && action('start', 'Start campaign', paused)}
        {c.status === 'ACTIVE' && action('pause', 'Pause campaign')}
        {c.status === 'PAUSED' && action('resume', 'Resume campaign', paused)}
        {['ACTIVE', 'COMPLETED'].includes(c.status) &&
          action('scanNow', 'Scan now', paused)}
        {c.status !== 'STOPPED' && action('stop', 'Stop campaign')}
      </div>
    )
  }
  const data = query.data
  const current = id ? data?.campaigns[0] : undefined
  const filtered = (data?.campaigns ?? [])
    .filter(
      (item) =>
        Boolean(id) ||
        ((!filter || item.status === filter) &&
          item.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())),
    )
    .sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name)
        : b.created_at.localeCompare(a.created_at),
    )
  return (
    <section className="campaigns space-y-5">
      {(id !== undefined || create) && <Link to="/campaigns">Back to campaigns</Link>}
      <h1 className="text-3xl font-semibold">
        {create ? 'New campaign' : (current?.name ?? 'Campaigns')}
      </h1>
      {guided && (
        <div className="panel">
          <span className="eyebrow">Campaign setup · Step {step + 1} of 5</span>
          <div className="steps">
            {[0, 1, 2, 3, 4].map((i) => (
              <span className={i <= step ? 'past' : ''} key={i} />
            ))}
          </div>
          <h2>
            {
              [
                'Goal and schedule',
                'Add YouTube videos',
                'Choose discovery rules',
                'Review operating mode',
                'Review your draft',
              ][step]
            }
          </h2>
          <p className="hint">
            {
              [
                'Choose a name you will recognize and how often to check for comments.',
                'Add one video at a time. Validation uses your YouTube allowance. You may skip this step.',
                'Assign a published profile below or open Keyword Management to prepare one.',
                'Manual rules are the default. Live AI, profiling and automatic replies remain restricted.',
                'Check your videos and rules before leaving setup. Starting a scan is a separate action.',
              ][step]
            }
          </p>
          {id && (
            <div className="lineup mt-4">
              <Button variant="secondary" onClick={() => jump(step - 1)}>
                {step === 1 ? 'Back to saved details' : 'Back'}
              </Button>
              <Button disabled={busy} onClick={() => jump(step === 4 ? 0 : step + 1)}>
                {step === 4 ? 'Finish setup' : 'Next'}
              </Button>
              <Link to="/campaigns">Exit to campaigns</Link>
            </div>
          )}
        </div>
      )}
      {id && !guided && (
        <nav className="tools" aria-label="Campaign sections">
          <a href="#videos">Videos</a>
          <a href="#relevant-comments">Comments and rules</a>
          <a href="#activity">Activity</a>
          <a href="#preferences">Preferences</a>
          {manage && current?.status === 'DRAFT' && (
            <Button onClick={() => jump(1)}>Continue setup</Button>
          )}
        </nav>
      )}
      {mutation.isError && <p role="alert">{mutation.error.message}</p>}
      {create ? (
        manage ? (
          <div className="panel">
            <CampaignForm busy={busy} save={(input) => act('create', draftId, input)} />
          </div>
        ) : (
          <p>Campaign management requires an owner or admin.</p>
        )
      ) : (
        <>
          {!id && (
            <>
              <p className="hint">
                Group videos around a goal, then choose when to check for comments.
              </p>
              <div className="tools">
                <input
                  type="search"
                  aria-label="Search campaigns"
                  placeholder="Search campaigns"
                  value={search}
                  onChange={(e) => {
                    find(e.target.value)
                    go(0)
                  }}
                />
                <select
                  aria-label="Campaign status"
                  value={filter}
                  onChange={(e) => {
                    choose(e.target.value)
                    go(0)
                  }}
                >
                  <option value="">All statuses</option>
                  {[...new Set(data?.campaigns.map((x) => x.status))].map((x) => (
                    <option value={x} key={x}>
                      {label(x)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Sort campaigns"
                  value={sort}
                  onChange={(e) => {
                    order(e.target.value)
                    go(0)
                  }}
                >
                  <option value="recent">Newest first</option>
                  <option value="name">Name A–Z</option>
                </select>
                {manage && (
                  <Button asChild>
                    <Link to="/campaigns/new">New campaign</Link>
                  </Button>
                )}
              </div>
            </>
          )}
          {query.isPending && <p role="status">Loading campaigns…</p>}
          {query.isError && (
            <p role="alert">
              Campaigns could not be loaded.{' '}
              <Button onClick={() => void query.refetch()}>Retry</Button>
            </p>
          )}
          {restricted ? (
            <p className="notice">
              Live scans are restricted while YouTube qualification permission is under
              review. You can edit drafts.
            </p>
          ) : (
            paused && (
              <p role="status">
                Waiting — scanning globally paused. Quota Guard controls when scans can
                run.
              </p>
            )
          )}
          {data && !data.campaigns.length && <p>No campaigns yet.</p>}
          {data && data.campaigns.length > 0 && !filtered.length && (
            <p>No campaigns match. Try clearing the filters.</p>
          )}
          {data &&
            filtered.slice(page * 10, page * 10 + 10).map((c) => {
              const videos = data.videos.filter(
                (v) => v.campaign_id === c.id && !v.deactivated_at,
              )
              return (
                <Card key={c.id} className="space-y-3 p-5">
                  <h2 className="text-xl font-semibold">
                    {id ? 'Overview' : <Link to={'/campaigns/' + c.id}>{c.name}</Link>}
                  </h2>
                  {c.description && <p>{c.description}</p>}
                  <p>
                    {label(c.status)} · {label(c.scan_mode)}{' '}
                    {c.monitoring_interval_minutes &&
                      ` · Every ${c.monitoring_interval_minutes} minutes`}
                  </p>
                  <p>
                    {videos.length} active videos ·{' '}
                    {videos.reduce((sum, v) => sum + v.comments_fetched, 0)} comments
                    observed · {videos.filter((v) => v.last_error_code).length} videos
                    with scan notices
                  </p>
                  <p>
                    Created {time(c.created_at)} · Last scan {time(c.last_scan_at)} · Next
                    scan {time(c.next_scan_at)}
                  </p>
                  {!guided && controls(c)}
                </Card>
              )
            })}
          {!id && filtered.length > 10 && (
            <div className="lineup">
              <Button disabled={!page} onClick={() => go(page - 1)}>
                Previous
              </Button>
              Page {page + 1}
              <Button
                disabled={(page + 1) * 10 >= filtered.length}
                onClick={() => go(page + 1)}
              >
                Next
              </Button>
            </div>
          )}
          {current && data && (
            <>
              <div id="videos" hidden={guided && step !== 1 && step !== 4}>
                <Card className="space-y-4 p-5">
                  <h2 className="text-xl font-semibold">Videos</h2>
                  {manage && current.status !== 'STOPPED' && (
                    <form
                      className="flex flex-wrap items-end gap-3"
                      onSubmit={(e) => {
                        e.preventDefault()
                        act('add', current.id, { url })
                      }}
                    >
                      <label>
                        YouTube video URL
                        <input
                          type="url"
                          required
                          value={url}
                          onChange={(e) => setUrl(e.target.value)}
                        />
                      </label>
                      <Button disabled={busy || !!status.data?.controls.all}>
                        Add video
                      </Button>
                    </form>
                  )}
                  {!data.videos.length && (
                    <p>Add a YouTube video to prepare the first scan.</p>
                  )}
                  {data.videos.map((v) => (
                    <article className="space-y-1 border-t py-3" key={v.id}>
                      {v.thumbnail_url && (
                        <img
                          src={v.thumbnail_url}
                          width="120"
                          height="90"
                          alt=""
                          loading="lazy"
                        />
                      )}
                      <h3>
                        {/^[A-Za-z0-9_-]{11}$/.test(v.youtube_video_id) ? (
                          <a
                            href={
                              'https://www.youtube.com/watch?v=' +
                              encodeURIComponent(v.youtube_video_id)
                            }
                          >
                            {v.video_title ?? v.youtube_video_id}
                          </a>
                        ) : (
                          'Video unavailable'
                        )}
                      </h3>
                      <p>
                        {v.youtube_video_id} ·{' '}
                        {v.video_channel_title ?? v.video_channel_id}
                      </p>
                      <p>
                        {v.deactivated_at ? 'Deactivated' : label(v.scan_status)} ·{' '}
                        {v.comments_fetched} observed · {v.new_comments_inserted} stored
                      </p>
                      <p>
                        Last scan {time(v.last_scan_at)} · Next scan{' '}
                        {time(v.next_scan_at)}
                      </p>
                      {v.last_error_code && <p>{label(v.last_error_code)}</p>}
                      {!v.deactivated_at && manage && (
                        <Button
                          disabled={busy}
                          onClick={() => {
                            if (
                              window.confirm(
                                'Deactivate this video and end its scheduled scans?',
                              )
                            )
                              act('remove', current.id, { id: v.id })
                          }}
                        >
                          Deactivate video
                        </Button>
                      )}
                    </article>
                  ))}
                </Card>
              </div>
              <div id="activity" hidden={guided}>
                <Activity campaign={current.id} />
                <ProspectSummary campaign={current.id} />
              </div>
              <div id="preferences" hidden={guided}>
                {workspace && (
                  <CampaignLanguageSettings
                    key={current.id + String(current.expected_prospect_language)}
                    campaign={current}
                    workspaceId={workspace.id}
                    canManage={manage}
                  />
                )}
              </div>
              <section hidden={guided && step === 1} id="relevant-comments">
                <CampaignRelevance
                  key={current.id}
                  id={current.id}
                  modeOnly={guided && step === 3}
                />
              </section>
              <div hidden={guided}>
                <Card className="space-y-2 p-5">
                  <h2 className="text-xl font-semibold">Recent scan activity</h2>
                  {!data.jobs.length && <p>No scans yet.</p>}
                  {data.jobs.map((j) => (
                    <p key={j.id}>
                      {time(j.created_at)} · {j.youtube_video_id} · {label(j.status)}{' '}
                      {j.last_error_code && ` · ${label(j.last_error_code)}`}
                    </p>
                  ))}
                </Card>
              </div>
              {manage && !guided && (
                <details key={current.id}>
                  <summary>Edit campaign</summary>
                  <CampaignForm
                    existing={current}
                    save={(input) => act('edit', current.id, input)}
                    busy={busy}
                  />
                </details>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}
