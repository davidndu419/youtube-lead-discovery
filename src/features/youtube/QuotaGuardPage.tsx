import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { useAuth } from '@/features/auth/AuthProvider'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { youtubeAction } from './youtube-api'

const pauseLabels = {
  all: 'all YouTube activity',
  scanning: 'scanning',
  monitoring: 'conversation polling',
  publishing: 'publishing',
}
const stamp = z.string().nullable()
const guardSchema = z.object({
  project: stamp,
  resetsAt: z.string(),
  reconciledAt: stamp,
  blocked: z
    .array(
      z.object({
        created_at: z.string(),
        operation: z.string(),
        reason: z.string(),
        correlation_id: z.string(),
      }),
    )
    .default([]),
  lastVariance: z.number().nullable().optional(),
  controls: z.object({
    all: z.boolean(),
    scanning: z.boolean(),
    monitoring: z.boolean(),
    publishing: z.boolean(),
  }),
  buckets: z.array(
    z.object({
      name: z.string(),
      limit: z.number(),
      recorded: z.number(),
      reserved: z.number(),
      remaining: z.number(),
    }),
  ),
  jobs: z.array(
    z.object({
      id: z.string(),
      youtube_video_id: z.string(),
      campaign_name: stamp.optional(),
      status: z.string(),
      pages_completed: z.number(),
      comments_fetched: z.number(),
      new_comments_inserted: z.number(),
      started_at: stamp,
      finished_at: stamp,
      scheduled_for: z.string(),
      last_error_code: stamp,
      correlation_id: z.string(),
      quota_estimate: z.number(),
      consumed: z.number(),
    }),
  ),
  usage: z.array(
    z.object({
      created_at: z.string(),
      method_name: z.string(),
      purpose: z.string().optional(),
      decision: z.string(),
      charged_estimate: z.number(),
      outcome: z.string(),
      correlation_id: z.string(),
    }),
  ),
  reservations: z.array(
    z.object({
      job_id: stamp,
      purpose: z.string().optional(),
      state: z.string(),
      reserved_units: z.number(),
      consumed_units: z.number(),
      released_units: z.number(),
      expires_at: z.string(),
      release_reason: stamp,
    }),
  ),
})
function when(value: string | null) {
  return value
    ? new Date(value).toLocaleString('en-US', {
        timeZone: 'America/Los_Angeles',
        timeZoneName: 'short',
      })
    : '—'
}

function DataTable({
  headers,
  rows,
  empty,
}: {
  headers: string[]
  rows: (string | number)[][]
  empty: string
}) {
  if (!rows.length) return <p className="text-sm text-slate-600">{empty}</p>
  return (
    <div className="overflow-x-auto" role="region" aria-label={headers.join(', ')}>
      <table className="w-full min-w-[34rem] text-left text-sm">
        <thead>
          <tr>
            {headers.map((h) => (
              <th className="px-2 py-2" key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr className="border-t border-slate-200" key={i}>
              {row.map((cell, k) => (
                <td className="px-2 py-2 align-top" key={k}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function QuotaGuardPage() {
  const liveScansOnHold = true
  const { workspace, role } = useWorkspace()
  const { user } = useAuth()
  const client = useQueryClient()
  const query = useQuery({
    queryKey: ['quota-guard', user?.id, workspace?.id],
    enabled: Boolean(user && workspace),
    queryFn: async () => guardSchema.parse(await youtubeAction(workspace!.id, 'guard')),
    refetchInterval: 15000,
    retry: false,
  })
  const [url, setUrl] = useState('')
  const [resume, setResume] = useState(false)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const canControl = role === 'owner' || role === 'admin'
  async function act(action: string, fields: Record<string, unknown>) {
    if (!workspace || pending) return
    setPending(true)
    setNotice('')
    try {
      const result = await youtubeAction(workspace.id, action, fields)
      if (action === 'scan')
        setNotice('Scan job ' + z.object({ job: z.uuid() }).parse(result).job)
      await Promise.all([
        query.refetch(),
        client.invalidateQueries({ queryKey: ['youtube-status'] }),
      ])
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'The request failed.')
    } finally {
      setPending(false)
    }
  }
  const g = query.data
  return (
    <section className="min-w-0 space-y-5">
      <h1 className="text-3xl font-bold tracking-tight">Quota Guard</h1>
      {query.isPending && <p role="status">Loading quota activity…</p>}
      {query.isError && (
        <p role="alert">
          Quota activity could not be loaded.{' '}
          <Button onClick={() => void query.refetch()}>Retry</Button>
        </p>
      )}
      {notice && (
        <p role="status" className="break-all">
          {notice}
        </p>
      )}
      {g && (
        <>
          <Card className="space-y-3 p-5">
            <h2 className="text-xl font-semibold">App measured / estimated</h2>
            <p className="hint">
              Daily YouTube allowance. Scroll each table sideways for more detail.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {g.buckets.map((b) => (
                <label key={b.name}>
                  {b.name} &middot; {b.remaining} of {b.limit} left today
                  <progress
                    className="block w-full accent-indigo-600"
                    value={Math.max(0, b.limit - b.remaining)}
                    max={Math.max(1, b.limit)}
                  />
                </label>
              ))}
            </div>
            <p>
              Google Cloud project <strong>{g.project ?? 'Unconfigured'}</strong>
            </p>
            <DataTable
              headers={[
                'Daily bucket',
                'Daily limit',
                'Usage today',
                'Active reserved units',
                'Estimated remaining',
              ]}
              rows={g.buckets.map((b) => [
                b.name === 'upload'
                  ? 'Video upload'
                  : b.name === 'search'
                    ? 'Search'
                    : 'General',
                b.limit,
                b.recorded,
                b.reserved,
                b.remaining,
              ])}
              empty="No active quota buckets."
            />
            <p>Pacific reset {when(g.resetsAt)}</p>
            <details>
              <summary>Compare with provider observations</summary>{' '}
              <p>
                Latest reconciliation{' '}
                {g.reconciledAt ? when(g.reconciledAt) : 'No manual observation recorded'}
                {g.lastVariance != null && ` · Variance ${g.lastVariance} units`}
              </p>
            </details>
            {g.buckets.some((b) => b.name === 'general' && b.remaining === 0) && (
              <p role="status">General capacity exhausted. Scans are deferred.</p>
            )}
          </Card>
          <Card className="space-y-3 p-5">
            <h2 className="text-xl font-semibold">Workload controls</h2>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(pauseLabels) as (keyof typeof pauseLabels)[]).map((key) =>
                canControl ? (
                  <Button
                    key={key}
                    variant="secondary"
                    disabled={pending}
                    onClick={() =>
                      void act('control', { control: key, paused: !g.controls[key] })
                    }
                  >
                    {g.controls[key] ? 'Resume' : 'Pause'} {pauseLabels[key]}
                  </Button>
                ) : (
                  <p key={key}>
                    {pauseLabels[key]} · {g.controls[key] ? 'Paused' : 'Enabled'}
                  </p>
                ),
              )}
            </div>
          </Card>
          {canControl &&
            import.meta.env.VITE_SUPABASE_URL ===
              'https://kpiiaivxihdnmalrevxn.supabase.co' && (
              <Card className="space-y-3 p-5">
                <h2 className="text-xl font-semibold">DEV video scan</h2>
                <p className="notice">
                  Live scans are on hold pending YouTube policy review.
                </p>
                <form
                  className="flex flex-wrap items-end gap-3"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!liveScansOnHold) void act('scan', { url, resume })
                  }}
                >
                  <label className="grid gap-1">
                    YouTube video URL
                    <input
                      required
                      type="url"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      className="rounded border px-3 py-2"
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={resume}
                      onChange={(e) => setResume(e.target.checked)}
                    />{' '}
                    Continue a recent partial scan
                  </label>
                  <Button
                    disabled={
                      liveScansOnHold ||
                      pending ||
                      g.controls.all ||
                      g.controls.scanning ||
                      !g.project
                    }
                  >
                    Run scan
                  </Button>
                </form>
              </Card>
            )}
          <Card className="min-w-0 space-y-3 p-5">
            <h2 className="text-xl font-semibold">Recent scan jobs</h2>
            <DataTable
              headers={[
                'Video',
                'Campaign',
                'Status',
                'Pages',
                'Observed',
                'New',
                'Reserved',
                'Consumed',
                'Started',
                'Finished',
                'Reason',
                'Next attempt',
                'Reference',
              ]}
              rows={g.jobs.map((j) => [
                j.youtube_video_id,
                j.campaign_name ?? 'Internal scan',
                j.status,
                j.pages_completed,
                j.comments_fetched,
                j.new_comments_inserted,
                j.quota_estimate,
                j.consumed,
                when(j.started_at),
                when(j.finished_at),
                j.last_error_code ?? '—',
                j.status === 'DEFERRED' ? when(j.scheduled_for) : '—',
                j.correlation_id,
              ])}
              empty="No scan jobs yet."
            />
            {canControl &&
              g.jobs
                .filter((j) =>
                  ['LEASED', 'QUEUED', 'RUNNING', 'DEFERRED'].includes(j.status),
                )
                .map((j) => (
                  <Button
                    key={j.id}
                    disabled={pending}
                    onClick={() => void act('cancelScan', { job: j.id })}
                  >
                    Cancel scan for {j.youtube_video_id}
                  </Button>
                ))}
          </Card>
          <details className="panel space-y-4">
            <summary>Advanced usage and reservation history</summary>
            <p className="hint">
              These records cover YouTube only. Check AI Control Centre and Translation
              Settings for their separate allowances.
            </p>{' '}
            <Card className="space-y-3 p-5">
              <h2 className="text-xl font-semibold">Recent reservations</h2>
              <DataTable
                headers={[
                  'Job',
                  'Workload',
                  'State',
                  'Reserved',
                  'Consumed',
                  'Released',
                  'Expires',
                  'Reason',
                ]}
                rows={g.reservations.map((r) => [
                  r.job_id ?? '—',
                  r.purpose ?? 'SCAN',
                  r.state,
                  r.reserved_units,
                  r.consumed_units,
                  r.released_units,
                  when(r.expires_at),
                  r.release_reason ?? '—',
                ])}
                empty="No recent reservations."
              />
            </Card>
            <Card className="space-y-3 p-5">
              <h2 className="text-xl font-semibold">Recent YouTube API usage</h2>
              <DataTable
                headers={[
                  'Time',
                  'Method',
                  'Workload',
                  'Decision',
                  'Outcome',
                  'Units',
                  'Reference',
                ]}
                rows={g.usage.map((u) => [
                  when(u.created_at),
                  u.method_name,
                  u.purpose ?? '—',
                  u.decision,
                  u.outcome,
                  u.charged_estimate,
                  u.correlation_id,
                ])}
                empty="No API attempts recorded."
              />
            </Card>
            <Card className="space-y-3 p-5">
              <h2 className="text-xl font-semibold">Blocked and deferred requests</h2>
              <DataTable
                headers={['Time', 'Operation', 'Reason', 'Reference']}
                rows={g.blocked.map((b) => [
                  when(b.created_at),
                  b.operation,
                  b.reason,
                  b.correlation_id,
                ])}
                empty="No recent blocked or deferred requests."
              />
            </Card>
          </details>
        </>
      )}
    </section>
  )
}
