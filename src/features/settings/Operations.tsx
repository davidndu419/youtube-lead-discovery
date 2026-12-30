import { useDebounced } from '@/lib/useDebounced'
import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { getSupabaseClient } from '@/lib/supabase'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import type { Json } from '@/types/database.generated'

const counts = z.record(z.string(), z.number())
const status = z.object({
  alerts: z.boolean(),
  held: z.boolean(),
  publishingPaused: z.boolean(),
  requests: z.array(
    z.object({ request_scope: z.string(), status: z.string(), requested_at: z.string() }),
  ),
  maintenance: counts.optional(),
  workers: z
    .array(
      z.object({
        kind: z.string(),
        active: z.boolean().nullable(),
        schedule: z.string().nullable(),
        last_attempt: z.string().nullable(),
        last_success: z.string().nullable(),
        failures: z.number(),
        pending: z.number(),
        oldest: z.string().nullable(),
        stale: z.number(),
        failed: z.number(),
        retries: z.number(),
      }),
    )
    .optional(),
  audit: z
    .array(
      z.object({
        action: z.string(),
        created_at: z.string(),
        actor_user_id: z.string().nullable(),
        outcome: z.string(),
        correlation_id: z.string().nullable(),
      }),
    )
    .optional(),
})
const historySchema = z.array(
  z.object({
    source_entity_type: z.string(),
    action: z.string(),
    status: z.string(),
    attempt_count: z.number(),
    updated_at: z.string(),
  }),
)
const date = (s: string | null) => (s ? new Date(s).toLocaleString() : 'No recent run')
const input = 'rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900'
async function rpc(w: string, action: string, data: Json = {}) {
  const res = await getSupabaseClient().rpc('phase9', {
    p_workspace: w,
    p_action: action,
    p_data: data,
  })
  if (res.error) throw new Error('Operation unavailable. Check your role and connection.')
  return res.data
}
function Totals({ values }: { values: Record<string, number> }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {Object.entries(values).map(([label, n]) => (
        <div key={label} className="rounded-lg bg-slate-50 p-3">
          <dt className="text-xs text-slate-600">{label}</dt>
          <dd className="text-xl font-semibold">{n.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  )
}
export function Activity({ campaign }: { campaign?: string }) {
  const { workspace } = useWorkspace()
  const [days, setDays] = useState(30)
  const data = useQuery({
    queryKey: ['activity', workspace?.id, campaign, days],
    enabled: !!workspace,
    queryFn: async () =>
      counts.parse(
        await rpc(workspace!.id, 'metrics', { days, campaign: campaign ?? null }),
      ),
    refetchInterval: 60000,
  })
  return (
    <Card className="space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">SignalDesk activity</h2>
        <select
          aria-label="Activity range"
          className={input}
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        >
          {[7, 30, 90].map((n) => (
            <option key={n} value={n}>
              Last {n} days
            </option>
          ))}
        </select>
      </div>
      <p className="text-sm text-slate-600">
        Counts from retained application records. Active campaigns and unread notices show
        the current state. SignalDesk calculates these counts independently of YouTube.
      </p>
      {data.data ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {Object.entries(data.data).map(([key, value]) => (
            <Link
              key={key}
              className="rounded-lg border p-3 hover:bg-indigo-50"
              to={
                (
                  {
                    'Unread notices': '/notifications',
                    'Campaigns active': '/campaigns',
                    'Scans started': '/campaigns',
                    'Comments linked': '/lead-discovery',
                    'Replies published': '/potential-engagements',
                    'Conversations opened': '/conversations',
                  } as Record<string, string>
                )[key] ?? '/campaigns'
              }
            >
              <span className="block text-sm text-slate-600">{key}</span>
              <strong className="mt-2 block text-2xl">{value.toLocaleString()} ↗</strong>
            </Link>
          ))}
        </div>
      ) : (
        <p>{data.error ? 'Activity unavailable.' : 'Loading activity...'}</p>
      )}
    </Card>
  )
}
export function Operations() {
  const { workspace, role } = useWorkspace()
  const id = workspace?.id
  const client = useQueryClient()
  const [offset, page] = useState(0)
  const [inputFilter, search] = useState('')
  const filter = useDebounced(inputFilter)
  const [scope, choose] = useState('ACCOUNT')
  const [confirm, type] = useState('')
  const admin = role === 'owner' || role === 'admin'
  const q = useQuery({
    queryKey: ['operations', id, offset, filter],
    placeholderData: (previous, query) =>
      query?.queryKey[1] === id && previous
        ? { ...previous, audit: previous.audit ? [] : undefined }
        : undefined,
    enabled: !!id,
    queryFn: async () => status.parse(await rpc(id!, 'status', { filter, offset })),
    refetchInterval: 30000,
  })
  const history = useQuery({
    queryKey: ['maintenance', id],
    enabled: !!id && admin,
    queryFn: async () => {
      const res = await getSupabaseClient().rpc('phase9_history', { p_workspace: id! })
      if (res.error) throw new Error('Unavailable')
      return historySchema.parse(res.data)
    },
    refetchInterval: 30000,
  })
  const change = useMutation({
    mutationFn: async (action: string) =>
      rpc(
        id!,
        action,
        action === 'notifications'
          ? { enabled: !q.data?.alerts }
          : action === 'delete'
            ? { scope, confirm }
            : {},
      ),
    onSuccess: async (_, action) => {
      if (action === 'delete') client.removeQueries({ type: 'inactive' })
      type('')
      await client.invalidateQueries()
    },
  })
  const s = q.data
  const loaded = Boolean(s)
  useEffect(() => {
    if (loaded && window.location.hash === '#publishing')
      document.getElementById('publishing')?.scrollIntoView?.()
  }, [loaded])
  if (!s)
    return (
      <p role="status">
        {q.error
          ? 'Operational settings are unavailable.'
          : 'Loading operational settings...'}
      </p>
    )
  return (
    <>
      <Card className="space-y-4 p-5">
        <h2 id="publishing" className="text-xl font-semibold">
          Operational controls
        </h2>
        <p>
          Public replies are{' '}
          {s.publishingPaused ? 'paused' : 'subject to review and dispatch checks'}.
        </p>
        {admin && (
          <>
            <Button
              className="bg-red-700 text-white hover:bg-red-800"
              disabled={change.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    'Stop publishing for this workspace? Replies already sent to YouTube cannot be recalled.',
                  )
                )
                  change.mutate('stop')
              }}
            >
              Emergency stop publishing
            </Button>
            <p className="text-sm">
              Stops new public reply dispatch and cancels unsent jobs. Requests already
              sent may complete. Review uncertain results before resuming in Quota Guard.
              Drafts and independent workloads stay available.
            </p>
          </>
        )}
        {s.held && (
          <p role="status" className="rounded-lg bg-amber-50 p-3">
            Live scans and derived scoring are on hold for YouTube policy review. A
            workload toggle cannot remove this hold.
          </p>
        )}
        <nav
          aria-label="Workload settings"
          className="flex flex-wrap gap-4 text-blue-700 underline"
        >
          <Link to="/quota-guard">Quota Guard</Link>
          <Link to="/youtube-connection">YouTube connection</Link>
          <Link to="/ai-control-centre">AI Control Centre</Link>
          <Link to="/translation-settings">Translation Settings</Link>
        </nav>
        <h3 className="font-semibold">Provider safety</h3>
        <p className="text-sm">
          Gemini, Groq, DeepL and Azure live dispatch is locked. Free eligibility and
          external processing permission are unverified. Check credential status on the
          provider pages. Automatic publishing is locked pending review.
        </p>
        <h3 className="font-semibold">In-app notifications</h3>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={s.alerts}
            disabled={change.isPending}
            onChange={() => change.mutate('notifications')}
          />{' '}
          Receive new notices and operational warnings
        </label>
        <p className="text-sm">
          Turning this off preserves messages and existing notices.
        </p>
        {change.isSuccess && change.variables !== 'delete' && (
          <p role="status">Control updated.</p>
        )}
        {change.isError && (
          <p role="alert">Change failed. Check permissions and connectivity.</p>
        )}
      </Card>
      {s.maintenance && (
        <Card className="space-y-4 p-5">
          <h2 id="health" className="text-xl font-semibold">
            Retention and worker health
          </h2>
          <p>
            Source records are reviewed by day 29 and redacted by day 30 if renewal fails.
            The worker checks deadlines every five minutes, including during pauses.
          </p>
          <Totals values={s.maintenance} />
          {((s.maintenance.Expired ?? 0) > 0 ||
            (s.maintenance['Cleanup failures (24h)'] ?? 0) > 0 ||
            (s.maintenance['Cleanup due'] ?? 0) >= 30) && (
            <p role="alert" className="font-semibold text-red-800">
              Retention requires investigation. Pause collection, check failed jobs and
              confirm cleanup before resuming.
            </p>
          )}
          <p className="text-sm">
            Scheduler history covers the last 24 hours. A successful tick does not prove
            an individual job succeeded.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {s.workers?.map((w) => (
              <div key={w.kind} className="space-y-1 rounded-lg border p-3 text-sm">
                <strong>{w.kind}</strong>
                <p>{w.active ? 'Scheduled (UTC) ' + w.schedule : 'Schedule inactive'}</p>
                <p>Last attempt {date(w.last_attempt)}</p>
                <p>Last success {date(w.last_success)}</p>
                <p>
                  {w.pending} pending / {w.retries} retries / {w.stale} stale leases
                </p>
                {w.oldest && <p>Oldest waiting since {date(w.oldest)}</p>}
                <p>
                  {w.failures} scheduler failures / {w.failed} recent job issues
                </p>
                {(!w.active ||
                  !w.last_success ||
                  w.stale + w.failures + w.failed > 0 ||
                  q.dataUpdatedAt - Date.parse(w.last_success) > 900000) && (
                  <p className="font-semibold text-amber-800">Needs attention</p>
                )}
              </div>
            ))}
          </div>
          <h3 className="font-semibold">Recent maintenance</h3>
          {history.data?.length ? (
            history.data.map((r, i) => (
              <p className="text-sm" key={i}>
                {date(r.updated_at)} / {r.source_entity_type} / {r.action} / {r.status} /{' '}
                {r.attempt_count} attempts
              </p>
            ))
          ) : (
            <p>{history.error ? 'History unavailable.' : 'No recent maintenance.'}</p>
          )}
        </Card>
      )}
      {s.audit && (
        <Card className="space-y-3 p-5">
          <h2 id="audit" className="text-xl font-semibold">
            Audit history
          </h2>
          <label className="flex flex-wrap items-center gap-2">
            Filter by action
            <input
              className={input}
              maxLength={60}
              value={inputFilter}
              onChange={(e) => {
                search(e.target.value)
                page(0)
              }}
            />
          </label>
          {s.audit.map((a, i) => (
            <div key={i} className="border-b py-2 text-sm break-words">
              <strong>{a.action}</strong> / {a.outcome}
              <p>
                {date(a.created_at)} / {a.actor_user_id ?? 'System'}
              </p>
              <small>Reference {a.correlation_id ?? 'Unavailable'}</small>
            </div>
          ))}
          {!s.audit.length && (
            <p role="status">
              {q.isPlaceholderData ? 'Filtering actions...' : 'No matching actions.'}
            </p>
          )}
          <div className="flex gap-3">
            <Button disabled={!offset} onClick={() => page(offset - 10)}>
              Newer
            </Button>
            <Button
              disabled={s.audit.length < 10 || offset >= 10000}
              onClick={() => page(offset + 10)}
            >
              Older
            </Button>
          </div>
        </Card>
      )}
      <Card className="space-y-3 p-5">
        <h2 id="privacy" className="text-xl font-semibold">
          Data and privacy
        </h2>
        <p>
          SignalDesk uses YouTube API Services to display public comments, channel
          information and replies. Public replies are visible on YouTube. SignalDesk is
          independent of YouTube.
        </p>
        <p>
          <a className="text-blue-700 underline" href="https://www.youtube.com/t/terms">
            YouTube Terms
          </a>{' '}
          /{' '}
          <a
            className="text-blue-700 underline"
            href="https://policies.google.com/privacy"
          >
            Google Privacy Policy
          </a>{' '}
          /{' '}
          <a
            className="text-blue-700 underline"
            href="https://security.google.com/settings/security/permissions"
          >
            Google account permissions
          </a>
        </p>
        <p>
          Disconnect YouTube before requesting workspace or YouTube data deletion. This
          removes stored source data from SignalDesk only. YouTube content stays public
          until removed on YouTube. Account and workspace closure require administrative
          review. Minimal security and usage records may remain.
        </p>
        <label className="flex flex-wrap items-center gap-2">
          Deletion request
          <select
            className={input}
            value={scope}
            onChange={(e) => {
              choose(e.target.value)
              type('')
            }}
          >
            <option value="ACCOUNT">My account</option>
            {role === 'owner' && (
              <>
                <option value="YOUTUBE">Stored YouTube data</option>
                <option value="WORKSPACE">Entire workspace</option>
              </>
            )}
          </select>
        </label>
        <label className="flex flex-wrap items-center gap-2">
          Type DELETE {scope} to confirm
          <input
            className={input}
            autoComplete="off"
            value={confirm}
            onChange={(e) => type(e.target.value)}
          />
        </label>
        <Button
          disabled={change.isPending || confirm !== 'DELETE ' + scope}
          onClick={() => change.mutate('delete')}
        >
          Request deletion
        </Button>
        {change.variables === 'delete' && (
          <p role="status">
            {change.isError
              ? 'Request failed. Check your role and disconnect YouTube first.'
              : change.isSuccess
                ? 'Request received. Check its status below.'
                : 'Submitting...'}
          </p>
        )}
        {s.requests.map((r, i) => (
          <p key={i}>
            {date(r.requested_at)} / {r.request_scope} / {r.status}
          </p>
        ))}
      </Card>
    </>
  )
}
