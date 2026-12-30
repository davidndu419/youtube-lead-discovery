import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { OutgoingTranslationPanel } from '@/features/translation/TranslationSettingsPage'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { getSupabaseClient } from '@/lib/supabase'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { z } from 'zod'

const fields = {
  objective: 'Campaign objective',
  audience: 'Target audience',
  opportunity: 'What counts as an opportunity?',
  guidance: 'What should we exclude?',
  business: 'Business or service',
  instructions: 'First reply guidance',
  tone: 'Preferred tone',
}
const stats = z.object({
  requests: z.number(),
  classification: z.number(),
  limited: z.number(),
  errors: z.number(),
  tokens: z.number().nullable(),
})
const status = z.object({
  enabled: z.boolean(),
  primary: z.string(),
  fallback: z.boolean(),
  limit: z.number(),
  mode: z.string(),
  automatic: z.boolean(),
  generation: z.boolean(),
  classification: z.boolean(),
  context: z.record(z.string(), z.string()).nullable(),
  source: z.string().nullable(),
  explanation: z.string().nullable(),
  keywords: z.array(z.object({ phrase: z.string() })).nullish(),
  publishingPaused: z.boolean(),
  monitoringPaused: z.boolean(),
  usage: z.record(z.string(), stats).nullable(),
  counts: z.object({
    pending: z.number(),
    fallback: z.number(),
    relevant: z.number(),
    irrelevant: z.number(),
    review: z.number(),
  }),
  recent: z
    .array(
      z.object({
        id: z.string(),
        state: z.string(),
        review: z.string().nullable(),
        original: z.string().nullable(),
        final_text: z.string().nullable(),
        prompt: z.string(),
        reason: z.string().nullable(),
        classification: z.string().nullable(),
        provider: z.string().nullable(),
        model: z.string().nullable(),
        error: z.string().nullable(),
        created_at: z.string(),
      }),
    )
    .nullable(),
})
function field(form: FormData, key: string) {
  const value = form.get(key)
  return typeof value === 'string' ? value : ''
}
const input =
  'block w-full rounded-md border border-slate-300 p-2 bg-white text-slate-900'
const human = (s: string) => s.toLowerCase().replaceAll('_', ' ')
export function AIControl({
  campaign,
  candidate,
  summary = false,
}: {
  campaign?: string
  candidate?: string
  summary?: boolean
}) {
  const { workspace, capabilities } = useWorkspace()
  const cache = useQueryClient()
  const full = !campaign && !candidate && !summary
  const can = capabilities.includes('campaigns.manage')
  async function call(
    action: string,
    data: Record<string, string | boolean | number | Record<string, string>> = {},
  ) {
    const { data: value, error } = await getSupabaseClient().rpc('phase6', {
      p_workspace: workspace!.id,
      p_action: action,
      p_data: { campaign, candidate, ...data },
    })
    if (error) throw error
    return value
  }
  const q = useQuery({
    queryKey: ['ai', workspace?.id, campaign, candidate],
    enabled: !!workspace,
    queryFn: async () => status.parse(await call('status')),
    refetchInterval: 30000,
    retry: false,
  })
  const health = useQuery({
    queryKey: ['provider-config', workspace?.id],
    enabled: !!workspace && full,
    queryFn: async () =>
      z
        .record(z.string(), z.boolean())
        .parse(
          (await getSupabaseClient().functions.invoke('ai', { body: { health: true } }))
            .data,
        ),
    retry: false,
  })
  const save = useMutation({
    mutationFn: async ([action, data]: Parameters<typeof call>) =>
      z.object({ state: z.string() }).parse(await call(action, data)),
    onSuccess: () => cache.invalidateQueries(),
  })
  const a = q.data
  if (!a)
    return full ? (
      <p role="status">{q.error ? 'AI settings unavailable.' : 'Loading AI settings…'}</p>
    ) : null
  const n = a.counts
  return (
    <Card className="space-y-4 p-5">
      <h2 className="text-xl font-semibold">
        {full ? 'AI Control Centre' : candidate ? a.source : 'Campaign intelligence'} · AI
        Mode {a.enabled ? 'on' : 'off'}
      </h2>
      <p className="hint">
        External processing requires approval and verified free-only billing. A configured
        provider alone does not authorize use.
      </p>
      {!candidate && (
        <p>
          {n.pending} awaiting evaluation · {n.relevant} AI relevant · {n.irrelevant} AI
          not relevant · {n.fallback} manual fallback · {n.review} awaiting review
        </p>
      )}
      {a.enabled && (
        <p className="rounded-lg bg-amber-50 p-3 text-amber-950">
          AI is unavailable.{' '}
          {a.classification
            ? 'Classification paused. Using Manual Mode.'
            : a.fallback
              ? 'Using Manual Mode when evaluation fails.'
              : 'Eligible comments will wait for AI.'}
        </p>
      )}
      {full && (
        <>
          <section className="grid gap-3 md:grid-cols-2">
            {Object.entries({
              Gemini: 'gemini-3.1-flash-lite',
              Groq: 'openai/gpt-oss-20b',
            }).map(([p, m]) => {
              const u = a.usage?.[p],
                used = u?.requests ?? 0
              return (
                <article className="rounded-lg border p-4" key={p}>
                  <strong>
                    {p} · {p === a.primary ? 'Primary' : 'Secondary'}
                  </strong>
                  <p>{m}</p>
                  <p>
                    {health.data
                      ? health.data[p]
                        ? 'Configured'
                        : 'Not configured'
                      : 'Configuration unknown'}{' '}
                    · Connectivity unverified
                  </p>
                  <p>
                    {used} / {a.limit} app requests in 24 hours · up to{' '}
                    {Math.max(0, a.limit - used)} remaining (estimate)
                  </p>
                  <p>
                    {u?.classification ?? 0} classifications ·{' '}
                    {used - (u?.classification ?? 0)} drafts · {u?.errors ?? 0} errors ·{' '}
                    {u?.limited ?? 0} rate limits · {u?.tokens ?? 'Unknown'} tokens
                  </p>
                </article>
              )
            })}
          </section>
          <p>
            Free tier only. Provider requests are blocked pending billing and data
            transfer verification. Provider allowance unknown.
          </p>
          <p>
            Publishing {a.publishingPaused ? 'paused' : 'unpaused'} · Monitoring{' '}
            {a.monitoringPaused ? 'paused' : 'unpaused'} · Automatic publishing locked
            until live acceptance.
          </p>
          <form
            key={JSON.stringify([
              a.enabled,
              a.primary,
              a.mode,
              a.limit,
              a.automatic,
              a.generation,
              a.classification,
              a.fallback,
            ])}
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              save.mutate([
                'configure',
                {
                  primary: field(f, 'primary'),
                  mode: field(f, 'mode'),
                  limit: Number(f.get('limit')),
                  enabled: f.has('enabled'),
                  automatic: f.has('automatic'),
                  fallback: f.has('fallback'),
                  classification: f.has('classification'),
                  generation: f.has('generation'),
                },
              ])
            }}
          >
            <fieldset
              disabled={!can || save.isPending}
              className="grid gap-4 md:grid-cols-2"
            >
              {(
                [
                  ['enabled', 'Enable AI Mode'],
                  ['fallback', 'Use Manual Mode if AI is unavailable'],
                  ['classification', 'Pause classification'],
                  ['generation', 'Pause reply generation'],
                  ['automatic', 'Allow automatic publishing once unlocked'],
                ] as const
              ).map(([k, label]) => (
                <label key={k}>
                  <input name={k} type="checkbox" defaultChecked={a[k]} /> {label}
                </label>
              ))}
              <label>
                Primary provider
                <select name="primary" className={input} defaultValue={a.primary}>
                  <option>Gemini</option>
                  <option>Groq</option>
                </select>
              </label>
              <label>
                Daily app limit per provider
                <input
                  className={input}
                  name="limit"
                  type="number"
                  required
                  min={1}
                  max={25}
                  defaultValue={a.limit}
                />
              </label>
              <label>
                Publishing mode
                <select className={input} defaultValue={a.mode} name="mode">
                  <option value="MANUAL">Manual</option>
                  <option value="APPROVAL_REQUIRED">Approval required</option>
                  <option value="AUTOMATIC">
                    Automatic (requires permission, locked)
                  </option>
                </select>
              </label>
              {can && <Button type="submit">Save AI settings</Button>}
            </fieldset>
          </form>
        </>
      )}
      {campaign && (
        <details>
          <summary>AI campaign guidance</summary>
          <form
            key={JSON.stringify(a.context)}
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              save.mutate([
                'guidance',
                {
                  context: Object.fromEntries(
                    Object.keys(fields).map((k) => [k, field(f, k)]),
                  ),
                },
              ])
            }}
          >
            <fieldset
              disabled={!can || save.isPending}
              className="grid gap-3 py-3 md:grid-cols-2"
            >
              {Object.entries(fields).map(([k, label]) => (
                <label key={k}>
                  {label}
                  <textarea
                    className={input}
                    maxLength={600}
                    name={k}
                    defaultValue={a.context?.[k]}
                  />
                </label>
              ))}
              <Button type="submit">Save guidance</Button>
              <Button type="button" onClick={() => save.mutate(['reprocess'])}>
                Reassess with current guidance
              </Button>
            </fieldset>
          </form>
        </details>
      )}
      {candidate && (
        <>
          <p>
            {a.explanation} {a.keywords?.map((k) => k.phrase).join(', ')}
          </p>
          {can &&
            a.enabled &&
            !a.generation &&
            a.source === 'AI' &&
            a.mode !== 'MANUAL' && (
              <Button disabled={save.isPending} onClick={() => save.mutate(['generate'])}>
                Generate or replace suggestion
              </Button>
            )}
        </>
      )}
      {!summary && (
        <section className="space-y-3">
          <h3 className="font-semibold">Recent decisions and provider events</h3>
          {!a.recent?.length && <p>No recent activity.</p>}
          {a.recent?.map((j) => (
            <article className="border-t pt-2" key={j.id}>
              <small>
                {new Date(j.created_at).toLocaleString()} · {j.provider} ·{' '}
              </small>
              <details>
                <summary>Provider details</summary>
                {j.model} {j.prompt}
              </details>
              <p>
                {human(j.classification ?? j.state)} {j.reason}{' '}
                {j.error && human(j.error)} {j.review && human(j.review)}
              </p>
              {j.original &&
                (j.review === 'PENDING' && can ? (
                  <AIDraftReviewForm
                    key={j.id + (j.final_text ?? j.original)}
                    jobId={j.id}
                    candidateId={candidate!}
                    initialText={j.final_text ?? j.original}
                    canApprove={a.mode === 'APPROVAL_REQUIRED'}
                    busy={save.isPending}
                    onSubmit={(action, text, draftId) =>
                      save.mutate([action, { job: j.id, text, draftId }])
                    }
                  />
                ) : (
                  <p>{j.final_text ?? j.original}</p>
                ))}
            </article>
          ))}
        </section>
      )}
      {save.error && (
        <p role="alert">
          Action blocked. Check permissions, automatic permission, eligibility, prior
          engagement and reply content.
        </p>
      )}
      {save.data && <p role="status">{human(save.data.state)}</p>}
    </Card>
  )
}

function AIDraftReviewForm({
  jobId,
  candidateId,
  initialText,
  canApprove,
  busy,
  onSubmit,
}: {
  jobId: string
  candidateId: string
  initialText: string
  canApprove: boolean
  busy: boolean
  onSubmit: (action: string, text: string, draftId: string) => void
}) {
  const [draftId] = useState(() => crypto.randomUUID())
  const [replyText, setReplyText] = useState(initialText)
  const [translationReady, setTranslationReady] = useState({
    finalText: initialText,
    requiresConfirmation: false,
    confirmed: true,
    targetLanguage: '',
  })
  const outboundText = translationReady.requiresConfirmation
    ? translationReady.finalText
    : replyText
  const needsConfirmation =
    translationReady.requiresConfirmation && !translationReady.confirmed

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const action = (e.nativeEvent.submitter as HTMLButtonElement).value
        if (action === 'approve' && needsConfirmation) return
        onSubmit(action, action === 'approve' ? outboundText : replyText, draftId)
      }}
    >
      <p>AI suggestion. Approval queues this exact text for public posting on YouTube.</p>
      <textarea
        dir="auto"
        aria-label="Edit AI reply draft"
        className={input}
        name="reply"
        value={replyText}
        onChange={(e) => {
          const next = e.target.value
          setReplyText(next)
          setTranslationReady((prev) => ({
            ...prev,
            finalText: prev.requiresConfirmation ? prev.finalText : next,
            confirmed: prev.requiresConfirmation ? false : true,
          }))
        }}
        maxLength={480}
      />
      <OutgoingTranslationPanel
        draftId={draftId}
        targetId={candidateId}
        follow={false}
        authorText={replyText}
        onAuthorTextChange={setReplyText}
        onFinalTextReady={setTranslationReady}
      />
      <fieldset disabled={busy} className="mt-2 flex flex-wrap gap-2">
        <Button type="submit" value="edit">
          Save edit
        </Button>
        <Button type="submit" value="reject">
          Reject
        </Button>
        {canApprove && (
          <Button type="submit" value="approve" disabled={needsConfirmation}>
            Approve and publish
          </Button>
        )}
      </fieldset>
      {jobId && needsConfirmation && (
        <p className="mt-1 text-xs text-amber-800" role="status">
          Confirm the exact translated text before approving this AI draft.
        </p>
      )}
    </form>
  )
}
