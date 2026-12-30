import type { Json } from '@/types/database.generated'
import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import {
  cachedTranslationSchema,
  type CachedTranslation,
  humanTranslationError,
  languageLabel,
  phase7Rpc,
  SUPPORTED_LANGUAGES,
  TRANSLATION_PROVIDERS,
  useTranslationHealth,
  useTranslationStatus,
} from './translation-api'

const inputClass =
  'mt-1 block w-full rounded-md border border-slate-300 bg-white p-2 text-sm text-slate-900'

function field(form: FormData, key: string) {
  const val = form.get(key)
  return typeof val === 'string' ? val : ''
}

export function TranslationSettingsPage() {
  const { workspace, capabilities } = useWorkspace()
  const cache = useQueryClient()
  const canManage = capabilities.includes('campaigns.manage')
  const statusQuery = useTranslationStatus(workspace?.id)
  const healthQuery = useTranslationHealth(workspace?.id, true)
  const [feedback, setFeedback] = useState<string>()

  const saveMutation = useMutation({
    mutationFn: async (data: Record<string, Json>) =>
      phase7Rpc(workspace!.id, 'configure', data),
    onSuccess: async () => {
      setFeedback('Translation settings saved.')
      await cache.invalidateQueries({ queryKey: ['translation', workspace?.id] })
      await cache.invalidateQueries({ queryKey: ['campaign-relevance'] })
      await cache.invalidateQueries({ queryKey: ['prospects'] })
      await cache.invalidateQueries({ queryKey: ['inbox'] })
    },
  })

  const invalidateMutation = useMutation({
    mutationFn: async () => phase7Rpc(workspace!.id, 'invalidateCache'),
    onSuccess: async () => {
      setFeedback('Cached workspace translations invalidated.')
      await cache.invalidateQueries({ queryKey: ['translation', workspace?.id] })
    },
  })

  const s = statusQuery.data
  if (statusQuery.isLoading) {
    return <p role="status">Loading translation settings…</p>
  }
  if (statusQuery.error || !s) {
    return <p role="alert">Translation settings could not be loaded.</p>
  }

  const exhausted =
    s.usage.estimatedCharsRemaining <= 0 || s.usage.estimatedRequestsRemaining <= 0

  return (
    <section aria-labelledby="translation-settings-title" className="max-w-5xl space-y-6">
      <div>
        <p className="text-sm font-semibold text-blue-700">Multilingual controls</p>
        <h1
          className="mt-1 text-3xl font-bold tracking-tight text-slate-950"
          id="translation-settings-title"
        >
          Translation Settings
        </h1>
        <p className="hint">
          Keep external translation off until data processing and free-only billing are
          verified. Review original wording before any public reply.
        </p>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Configure comment and conversation translation independently of AI Mode.
          Original YouTube text is always preserved as the source of truth.
        </p>
      </div>

      <Card className="space-y-2 border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        <strong>
          {s.liveDispatchLocked
            ? 'Live external dispatch safety lock active'
            : 'Live external dispatch enabled'}
        </strong>
        <p>
          {s.lockReason} Free-only policy enforced; paid upgrades and AI translation
          fallbacks are blocked.
        </p>
        {exhausted && (
          <p role="status" className="font-semibold">
            {humanTranslationError('QUOTA_EXHAUSTED')}
          </p>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {Object.values(TRANSLATION_PROVIDERS).map((provider) => {
          const h = healthQuery.data?.providers?.[provider.id]
          const isPrimary = s.provider === provider.id
          const isFallback = s.fallbackProvider === provider.id
          return (
            <Card className="space-y-2 p-4" key={provider.id}>
              <div className="flex items-center justify-between gap-2">
                <strong className="text-slate-950">{provider.label}</strong>
                <span className="text-xs font-semibold text-slate-600">
                  {isPrimary ? 'Primary' : isFallback ? 'Fallback' : 'Standby'}
                </span>
              </div>
              <p className="text-xs text-slate-600">{provider.freePolicy}</p>
              <p className="text-sm text-slate-800">
                Server credential:{' '}
                {h
                  ? h.configured
                    ? h.freeKeyFormatValid
                      ? 'Configured (free key format)'
                      : 'Configured (free-only key format unverified)'
                    : 'Not configured'
                  : 'Checking…'}{' '}
                · Connectivity unverified
              </p>
              <p className="text-xs text-slate-500">
                Docs checked {provider.verifiedDate}
              </p>
            </Card>
          )
        })}
      </div>

      <Card className="space-y-4 p-5">
        <h2 className="text-lg font-semibold text-slate-950">
          Usage and allowance (estimates)
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase">
              Characters (30-day measured)
            </p>
            <p className="mt-1 text-lg font-semibold text-slate-900">
              {s.usage.charsUsed30d.toLocaleString()} / {s.charLimit.toLocaleString()}
            </p>
            <p className="text-xs text-slate-600">
              Estimated remaining: {s.usage.estimatedCharsRemaining.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase">
              Requests (24h measured)
            </p>
            <p className="mt-1 text-lg font-semibold text-slate-900">
              {s.usage.requests24h} / {s.requestLimit}
            </p>
            <p className="text-xs text-slate-600">
              Estimated remaining: {s.usage.estimatedRequestsRemaining}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase">
              Cache &amp; reliability (30d)
            </p>
            <p className="mt-1 text-lg font-semibold text-slate-900">
              {s.usage.cacheHits30d} cache hits · {s.cache.validEntries} cached
            </p>
            <p className="text-xs text-slate-600">
              {s.usage.errors30d} errors · {s.usage.blocked30d} blocked
            </p>
          </div>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              disabled={invalidateMutation.isPending}
              onClick={() => invalidateMutation.mutate()}
            >
              Invalidate cached translations
            </Button>
            <span className="text-xs text-slate-500">
              {s.cache.supersededEntries} superseded cache entries
            </span>
          </div>
        )}
      </Card>

      <Card className="p-5">
        <h2 className="text-lg font-semibold text-slate-950">Workspace configuration</h2>
        {!canManage && (
          <p className="mt-2 text-sm text-amber-800">
            Configuration changes require a workspace owner or admin.
          </p>
        )}
        <form
          key={JSON.stringify([
            s.enabled,
            s.paused,
            s.provider,
            s.fallbackProvider,
            s.autoFallback,
            s.preferredLanguage,
            s.automaticTranslation,
            s.outgoingEnabled,
            s.defaultReplyLanguage,
            s.charLimit,
            s.requestLimit,
          ])}
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            setFeedback(undefined)
            const f = new FormData(e.currentTarget)
            saveMutation.mutate({
              enabled: f.has('enabled'),
              paused: f.has('paused'),
              provider: field(f, 'provider'),
              fallbackProvider: field(f, 'fallbackProvider') || null,
              autoFallback: f.has('autoFallback'),
              preferredLanguage: field(f, 'preferredLanguage'),
              automaticTranslation: f.has('automaticTranslation'),
              outgoingEnabled: f.has('outgoingEnabled'),
              defaultReplyLanguage: field(f, 'defaultReplyLanguage'),
              charLimit: Number(field(f, 'charLimit')),
              requestLimit: Number(field(f, 'requestLimit')),
            })
          }}
        >
          <fieldset
            disabled={!canManage || saveMutation.isPending}
            className="grid gap-4 md:grid-cols-2"
          >
            <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
              <input name="enabled" type="checkbox" defaultChecked={s.enabled} /> Enable
              Translation Mode
            </label>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
              <input name="paused" type="checkbox" defaultChecked={s.paused} /> Pause
              translation dispatch
            </label>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
              <input
                name="automaticTranslation"
                type="checkbox"
                defaultChecked={s.automaticTranslation}
              />{' '}
              Auto-translate eligible incoming leads &amp; replies
            </label>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
              <input
                name="outgoingEnabled"
                type="checkbox"
                defaultChecked={s.outgoingEnabled}
              />{' '}
              Enable outgoing reply translation preview
            </label>
            <label className="text-sm font-medium text-slate-800">
              Operator preferred language
              <select
                className={inputClass}
                name="preferredLanguage"
                defaultValue={s.preferredLanguage}
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} ({l.code})
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium text-slate-800">
              Default outgoing target language
              <select
                className={inputClass}
                name="defaultReplyLanguage"
                defaultValue={s.defaultReplyLanguage}
              >
                <option value="PROSPECT">Detected prospect language (recommended)</option>
                <option value="ORIGINAL">Keep operator original language</option>
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} ({l.code})
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium text-slate-800">
              Primary free provider
              <select className={inputClass} name="provider" defaultValue={s.provider}>
                {Object.values(TRANSLATION_PROVIDERS).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium text-slate-800">
              Fallback free provider (optional)
              <select
                className={inputClass}
                name="fallbackProvider"
                defaultValue={s.fallbackProvider ?? ''}
              >
                <option value="">None (stay on original text)</option>
                {Object.values(TRANSLATION_PROVIDERS).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-800 md:col-span-2">
              <input
                name="autoFallback"
                type="checkbox"
                defaultChecked={s.autoFallback}
              />{' '}
              Allow fallback to secondary verified free-only provider on outage/rate-limit
            </label>
            <label className="text-sm font-medium text-slate-800">
              30-day character allowance (app limit)
              <input
                className={inputClass}
                name="charLimit"
                type="number"
                min={1000}
                max={500000}
                required
                defaultValue={s.charLimit}
              />
            </label>
            <label className="text-sm font-medium text-slate-800">
              24-hour request allowance (app limit)
              <input
                className={inputClass}
                name="requestLimit"
                type="number"
                min={1}
                max={2000}
                required
                defaultValue={s.requestLimit}
              />
            </label>
          </fieldset>
          {canManage && (
            <div className="flex items-center gap-3">
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Saving…' : 'Save translation settings'}
              </Button>
              {feedback && (
                <p className="text-sm text-slate-700" role="status">
                  {feedback}
                </p>
              )}
              {(saveMutation.error ?? invalidateMutation.error) && (
                <p className="text-sm text-red-700" role="alert">
                  {(saveMutation.error ?? invalidateMutation.error)?.message}
                </p>
              )}
            </div>
          )}
        </form>
      </Card>

      <Card className="space-y-2 p-5">
        <h2 className="text-lg font-semibold text-slate-950">
          Supported languages (BCP 47)
        </h2>
        <p className="text-sm text-slate-600">
          {SUPPORTED_LANGUAGES.map((l) => `${l.label} (${l.code})`).join(' · ')}
        </p>
      </Card>

      <Card className="space-y-3 p-5">
        <h2 className="text-lg font-semibold text-slate-950">
          Recent translation jobs and provider errors
        </h2>
        {s.recent.length === 0 && s.recentErrors.length === 0 ? (
          <p className="text-sm text-slate-600">No recent translation requests.</p>
        ) : (
          <div className="space-y-2">
            {s.recent.map((job) => (
              <div
                className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm"
                key={job.id}
              >
                <span>
                  {job.source_entity_type} · {job.source_language} → {job.target_language}{' '}
                  · {job.character_estimate} chars
                </span>
                <span className="text-slate-600">
                  {job.state}
                  {job.error ? ` (${humanTranslationError(job.error)})` : ''}
                </span>
              </div>
            ))}
            {s.recentErrors.map((err) => (
              <p className="border-t pt-2 text-xs text-red-700" key={err.id}>
                {new Date(err.created_at).toLocaleString()} · {err.provider} ·{' '}
                {err.source_language} → {err.target_language} ·{' '}
                {humanTranslationError(err.error_category)}
              </p>
            ))}
          </div>
        )}
      </Card>
    </section>
  )
}

export function TranslationStatusSummary() {
  const { workspace } = useWorkspace()
  const q = useTranslationStatus(workspace?.id)
  if (!q.data) return null
  const s = q.data
  const exhausted =
    s.usage.estimatedCharsRemaining <= 0 || s.usage.estimatedRequestsRemaining <= 0

  return (
    <Card className="flex flex-col gap-2 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="font-semibold text-slate-950">
          Translation {s.enabled ? (s.paused ? 'paused' : 'enabled') : 'off'}
        </h2>
        <p className="text-sm text-slate-600">
          Preferred language: {languageLabel(s.preferredLanguage)} ·{' '}
          {exhausted
            ? 'Translation allowance exhausted.'
            : s.liveDispatchLocked
              ? 'Live provider dispatch locked; local detection & cache active.'
              : 'Ready.'}
        </p>
      </div>
      <Link className="text-sm font-medium text-blue-700" to="/translation-settings">
        Translation Settings
      </Link>
    </Card>
  )
}

export function CommentTranslationBlock({
  entityType,
  entityId,
  originalText,
  languageCode,
  detectionSource,
  cachedTranslation,
  preferredLanguage,
  translationEnabled,
}: {
  entityType: 'comment' | 'conversation_message'
  entityId: string
  originalText: string
  languageCode: string | null | undefined
  detectionSource?: string | null | undefined
  cachedTranslation: CachedTranslation | undefined
  preferredLanguage: string
  translationEnabled: boolean
}) {
  const { workspace, capabilities } = useWorkspace()
  const cache = useQueryClient()
  const canManage = capabilities.includes('campaigns.manage')
  const [view, setView] = useState<'original' | 'translated'>('original')
  const [statusNote, setStatusNote] = useState<string>()

  const overrideMutation = useMutation({
    mutationFn: async (lang: string) =>
      phase7Rpc(workspace!.id, 'overrideLanguage', {
        entityType,
        entityId,
        sourceLanguage: lang,
      }),
    onSuccess: async () => {
      setStatusNote('Source language updated.')
      await cache.invalidateQueries({ queryKey: ['campaign-relevance'] })
      await cache.invalidateQueries({ queryKey: ['prospects'] })
      await cache.invalidateQueries({ queryKey: ['inbox'] })
    },
  })

  const translateMutation = useMutation({
    mutationFn: async () =>
      z.object({ state: z.string() }).parse(
        await phase7Rpc(workspace!.id, 'requestTranslation', {
          entityType,
          entityId,
          targetLanguage: preferredLanguage,
        }),
      ),
    onSuccess: async (res) => {
      if (res.state === 'CACHED') {
        setView('translated')
        setStatusNote('Loaded cached translation.')
      } else if (res.state === 'SAME_LANGUAGE') {
        setStatusNote('Already in your preferred language.')
      } else if (res.state === 'QUOTA_EXHAUSTED') {
        setStatusNote(humanTranslationError('QUOTA_EXHAUSTED'))
      } else if (res.state === 'QUEUED') {
        setStatusNote(
          'Translation queued. Live provider dispatch is locked. Original text remains available.',
        )
      } else if (res.state === 'PAUSED' || res.state === 'DISABLED') {
        setStatusNote('Translation is currently disabled or paused.')
      } else {
        setStatusNote(humanTranslationError(res.state))
      }
      await cache.invalidateQueries({ queryKey: ['campaign-relevance'] })
      await cache.invalidateQueries({ queryKey: ['prospects'] })
      await cache.invalidateQueries({ queryKey: ['inbox'] })
      await cache.invalidateQueries({ queryKey: ['translation'] })
    },
  })

  const hasTranslation = Boolean(
    translationEnabled &&
    cachedTranslation?.text &&
    cachedTranslation.targetLanguage === preferredLanguage,
  )
  const effectiveView =
    view === 'translated' && hasTranslation ? 'translated' : 'original'
  const showTranslateButton =
    translationEnabled &&
    canManage &&
    languageCode?.toLowerCase() !== preferredLanguage.toLowerCase()

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <span>
          {effectiveView === 'translated'
            ? `Translated · ${languageLabel(cachedTranslation?.targetLanguage)}`
            : `Original · ${languageLabel(languageCode)}`}
        </span>
        {detectionSource && <span>({detectionSource.replaceAll('_', ' ')})</span>}
        {hasTranslation && (
          <div className="inline-flex gap-1">
            <button
              type="button"
              className={`rounded border px-2 py-0.5 ${effectiveView === 'original' ? 'bg-slate-900 text-white' : 'bg-white'}`}
              onClick={() => setView('original')}
            >
              Original
            </button>
            <button
              type="button"
              className={`rounded border px-2 py-0.5 ${effectiveView === 'translated' ? 'bg-slate-900 text-white' : 'bg-white'}`}
              onClick={() => setView('translated')}
            >
              Translated
            </button>
          </div>
        )}
        {showTranslateButton && !hasTranslation && (
          <button
            type="button"
            className="rounded border px-2 py-0.5 text-blue-700"
            disabled={translateMutation.isPending}
            onClick={() => translateMutation.mutate()}
          >
            {translateMutation.isPending
              ? 'Requesting…'
              : `Translate to ${preferredLanguage}`}
          </button>
        )}
        {canManage && (
          <label className="inline-flex items-center gap-1">
            <span className="sr-only">Override source language</span>
            <select
              aria-label="Source language"
              className="rounded border px-1 py-0.5 text-xs"
              value={languageCode ?? 'und'}
              disabled={overrideMutation.isPending}
              onChange={(e) => overrideMutation.mutate(e.target.value)}
            >
              <option value="und">Undetermined</option>
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} ({l.code})
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {effectiveView === 'translated' && cachedTranslation?.text ? (
        <div className="space-y-1">
          <blockquote className="border-l-2 border-blue-400 pl-3 break-words whitespace-pre-wrap">
            {cachedTranslation.text}
          </blockquote>
          <p className="text-xs text-slate-500">
            Original ({languageLabel(languageCode)}): {originalText}
          </p>
        </div>
      ) : (
        <blockquote className="border-l-2 pl-3 break-words whitespace-pre-wrap">
          {originalText}
        </blockquote>
      )}

      {statusNote && (
        <p className="text-xs text-slate-600" role="status">
          {statusNote}
        </p>
      )}
      {(translateMutation.error ?? overrideMutation.error) && (
        <p className="text-xs text-red-700" role="alert">
          {(translateMutation.error ?? overrideMutation.error)?.message}
        </p>
      )}
    </div>
  )
}

export interface OutgoingTranslationState {
  authorText: string
  translatedText: string
  targetLanguage: string
  useTranslation: boolean
  confirmed: boolean
}

export function OutgoingTranslationPanel({
  draftId,
  targetId,
  follow,
  authorText,
  onAuthorTextChange,
  suggestedTargetLanguage,
  sourceLanguage,
  initialTranslatedText,
  initialTargetLanguage,
  initialConfirmed,
  initialUseOriginal,
  onFinalTextReady,
}: {
  draftId: string
  targetId: string
  follow: boolean
  authorText: string
  onAuthorTextChange: (value: string) => void
  suggestedTargetLanguage?: string | null
  sourceLanguage?: string
  initialTranslatedText?: string | null
  initialTargetLanguage?: string | null
  initialConfirmed?: boolean
  initialUseOriginal?: boolean
  onFinalTextReady: (state: {
    finalText: string
    requiresConfirmation: boolean
    confirmed: boolean
    targetLanguage: string
  }) => void
}) {
  const { workspace } = useWorkspace()
  const cache = useQueryClient()
  const statusQuery = useTranslationStatus(workspace?.id)
  const tStatus = statusQuery.data

  const [useTranslation, setUseTranslation] = useState(
    Boolean(initialTranslatedText && !initialUseOriginal),
  )
  const [selectedTarget, setTargetLang] = useState(initialTargetLanguage)
  const targetLang =
    selectedTarget ??
    (tStatus?.defaultReplyLanguage === 'ORIGINAL'
      ? ''
      : tStatus?.defaultReplyLanguage && tStatus.defaultReplyLanguage !== 'PROSPECT'
        ? tStatus.defaultReplyLanguage
        : undefined) ??
    (suggestedTargetLanguage && suggestedTargetLanguage !== 'und'
      ? suggestedTargetLanguage
      : '')
  const [translatedText, setTranslatedText] = useState(initialTranslatedText ?? '')
  const [confirmed, setConfirmed] = useState(Boolean(initialConfirmed))
  const [previousAuthor, setPreviousAuthor] = useState(authorText)
  if (previousAuthor !== authorText) {
    setPreviousAuthor(authorText)
    setConfirmed(false)
  }
  const [feedback, setFeedback] = useState<string>()

  const effectiveSourceLang = sourceLanguage ?? tStatus?.preferredLanguage ?? 'en'

  function emitReady(
    nextUseTranslation: boolean,
    nextAuthor: string,
    nextTranslated: string,
    nextTarget: string,
    nextConfirmed: boolean,
  ) {
    if (!nextUseTranslation) {
      onFinalTextReady({
        finalText: nextAuthor,
        requiresConfirmation: false,
        confirmed: true,
        targetLanguage: effectiveSourceLang,
      })
    } else {
      onFinalTextReady({
        finalText: nextTranslated,
        requiresConfirmation: true,
        confirmed: nextConfirmed && Boolean(nextTranslated.trim()) && Boolean(nextTarget),
        targetLanguage: nextTarget,
      })
    }
  }

  const saveDraftMutation = useMutation({
    scope: { id: draftId },
    mutationFn: async (opts: {
      author: string
      translated: string
      target: string
      status: string
      useOriginal: boolean
    }) =>
      phase7Rpc(workspace!.id, 'saveTranslationDraft', {
        draftId,
        targetId,
        follow,
        text: opts.author,
        sourceLanguage: effectiveSourceLang,
        targetLanguage: opts.target || null,
        translatedText: opts.translated,
        provider: tStatus?.provider ?? 'deepl_free',
        model:
          tStatus?.provider === 'azure_translator_f0' ? 'azure-v3-f0' : 'deepl-v2-free',
        status: opts.status,
        useOriginal: opts.useOriginal,
      }),
  })

  const lastSource = useRef(authorText)
  const persistedApproval = useRef(Boolean(initialConfirmed))
  const { mutate: persistDraft } = saveDraftMutation
  useEffect(() => {
    if (lastSource.current === authorText) return
    lastSource.current = authorText
    if (!useTranslation || !persistedApproval.current) return
    persistedApproval.current = false
    persistDraft({
      author: authorText,
      translated: translatedText,
      target: targetLang,
      status: 'EDITED',
      useOriginal: false,
    })
  }, [authorText, persistDraft, targetLang, translatedText, useTranslation])

  const generateMutation = useMutation({
    onMutate: () => {
      setConfirmed(false)
      emitReady(true, authorText, translatedText, targetLang, false)
    },
    mutationFn: async () => {
      if (!targetLang || targetLang === 'und') {
        throw new Error('Select a valid target language first.')
      }
      await saveDraftMutation.mutateAsync({
        author: authorText,
        translated: translatedText,
        target: targetLang,
        status: 'PENDING',
        useOriginal: false,
      })
      return z
        .object({ state: z.string(), record: cachedTranslationSchema.optional() })
        .parse(
          await phase7Rpc(workspace!.id, 'requestTranslation', {
            entityType: 'draft',
            entityId: draftId,
            text: authorText,
            sourceLanguage: effectiveSourceLang,
            targetLanguage: targetLang,
          }),
        )
    },
    onSuccess: async (res) => {
      setConfirmed(false)
      if (res.state === 'CACHED' && res.record?.text) {
        setTranslatedText(res.record.text)
        setFeedback(
          'Loaded cached translation preview. Review and confirm before publishing.',
        )
        await saveDraftMutation.mutateAsync({
          author: authorText,
          translated: res.record.text,
          target: targetLang,
          status: 'COMPLETED',
          useOriginal: false,
        })
        emitReady(true, authorText, res.record.text, targetLang, false)
      } else if (res.state === 'SAME_LANGUAGE') {
        setFeedback('Draft is already in the selected target language.')
      } else if (res.state === 'QUOTA_EXHAUSTED') {
        setFeedback(humanTranslationError('QUOTA_EXHAUSTED'))
      } else if (res.state === 'QUEUED') {
        setFeedback(
          tStatus?.liveDispatchLocked
            ? humanTranslationError('POLICY_BLOCKED')
            : 'Translation preview queued. You can edit the translated text manually or send the original.',
        )
      } else {
        setFeedback(humanTranslationError(res.state))
      }
    },
  })

  const confirmMutation = useMutation({
    mutationFn: async () => {
      await saveDraftMutation.mutateAsync({
        author: authorText,
        translated: translatedText,
        target: targetLang,
        status: 'EDITED',
        useOriginal: false,
      })
      await phase7Rpc(workspace!.id, 'confirmTranslationDraft', {
        draftId,
        targetId,
        finalText: translatedText,
        targetLanguage: targetLang,
      })
      return { authorText, translatedText, targetLang }
    },
    onSuccess: async (snapshot) => {
      if (
        snapshot.authorText !== authorText ||
        snapshot.translatedText !== translatedText ||
        snapshot.targetLang !== targetLang ||
        !useTranslation
      )
        return
      persistedApproval.current = true
      setConfirmed(true)
      setFeedback('Exact translated text confirmed for public YouTube reply.')
      emitReady(true, authorText, translatedText, targetLang, true)
      await cache.invalidateQueries({ queryKey: ['inbox'] })
    },
  })

  const clearMutation = useMutation({
    scope: { id: draftId },
    mutationFn: async () =>
      phase7Rpc(workspace!.id, 'clearTranslationDraft', {
        draftId,
        targetId,
      }),
    onSuccess: async () => {
      persistedApproval.current = false
      setUseTranslation(false)
      setConfirmed(false)
      setFeedback('Switched back to original operator text.')
      emitReady(false, authorText, translatedText, targetLang, false)
      await cache.invalidateQueries({ queryKey: ['inbox'] })
    },
  })

  if (!tStatus || !tStatus.enabled || tStatus.paused || !tStatus.outgoingEnabled) {
    return null
  }

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
          <input
            type="checkbox"
            checked={useTranslation}
            onChange={(e) => {
              const checked = e.target.checked
              setUseTranslation(checked)
              setConfirmed(false)
              emitReady(checked, authorText, translatedText, targetLang, false)
              if (!checked) {
                clearMutation.mutate()
              }
            }}
          />{' '}
          Translate outgoing reply ({languageLabel(effectiveSourceLang)} → target)
        </label>
        {useTranslation && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => clearMutation.mutate()}
          >
            Use original text instead
          </Button>
        )}
      </div>

      {useTranslation && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-semibold text-slate-700">
              Target language
              <select
                aria-label="Outgoing target language"
                className="mt-1 block rounded border bg-white p-1.5 text-sm"
                value={targetLang}
                onChange={(e) => {
                  const nextLang = e.target.value
                  setTargetLang(nextLang)
                  setConfirmed(false)
                  emitReady(true, authorText, translatedText, nextLang, false)
                  if (translatedText.trim()) {
                    saveDraftMutation.mutate({
                      author: authorText,
                      translated: translatedText,
                      target: nextLang,
                      status: 'EDITED',
                      useOriginal: false,
                    })
                  }
                }}
              >
                <option value="">Select target language…</option>
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} ({l.code})
                  </option>
                ))}
              </select>
            </label>
            <Button
              type="button"
              variant="secondary"
              disabled={!authorText.trim() || !targetLang || generateMutation.isPending}
              onClick={() => generateMutation.mutate()}
            >
              {generateMutation.isPending
                ? 'Translating…'
                : translatedText
                  ? 'Regenerate translation'
                  : 'Generate translation preview'}
            </Button>
          </div>

          <div className="space-y-1 text-xs text-slate-600">
            <p>
              <strong>Original ({languageLabel(effectiveSourceLang)}):</strong>{' '}
              {authorText || '—'}
            </p>
          </div>

          <label className="block text-xs font-semibold text-slate-700">
            Final translated text ({languageLabel(targetLang)} — review or edit before
            confirming)
            <textarea
              className="mt-1 block w-full rounded border bg-white p-2 text-sm font-normal"
              rows={3}
              maxLength={10000}
              value={translatedText}
              onChange={(e) => {
                const nextText = e.target.value
                if (confirmed)
                  persistDraft({
                    author: authorText,
                    translated: nextText,
                    target: targetLang,
                    status: 'EDITED',
                    useOriginal: false,
                  })
                persistedApproval.current = false
                setTranslatedText(nextText)
                setConfirmed(false)
                emitReady(true, authorText, nextText, targetLang, false)
              }}
            />
          </label>

          <p className="text-xs text-amber-900">
            Public YouTube warning: only the exact confirmed text below will be sent to
            YouTube. Editing the original or translated draft clears confirmation.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              disabled={
                !authorText.trim() ||
                generateMutation.isPending ||
                clearMutation.isPending ||
                !translatedText.trim() ||
                !targetLang ||
                targetLang === 'und' ||
                confirmed ||
                confirmMutation.isPending
              }
              onClick={() => confirmMutation.mutate()}
            >
              {confirmed
                ? 'Exact translated text confirmed'
                : 'Confirm exact final reply'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={
                !authorText.trim() ||
                !targetLang ||
                confirmed ||
                saveDraftMutation.isPending ||
                confirmMutation.isPending
              }
              onClick={() =>
                persistDraft(
                  {
                    author: authorText,
                    translated: translatedText,
                    target: targetLang,
                    status: 'EDITED',
                    useOriginal: false,
                  },
                  {
                    onSuccess: () =>
                      setFeedback(
                        'Translation draft saved. Review and confirm before publishing.',
                      ),
                  },
                )
              }
            >
              Save translation draft
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                onAuthorTextChange(authorText)
                clearMutation.mutate()
                setUseTranslation(false)
                setConfirmed(false)
                emitReady(false, authorText, '', '', false)
              }}
            >
              Cancel translation
            </Button>
          </div>
        </div>
      )}

      {feedback && (!feedback.startsWith('Exact translated') || confirmed) && (
        <p className="text-xs text-slate-700" role="status">
          {feedback}
        </p>
      )}
      {(clearMutation.error ??
        generateMutation.error ??
        confirmMutation.error ??
        saveDraftMutation.error) && (
        <p className="text-xs text-red-700" role="alert">
          {
            (
              clearMutation.error ??
              generateMutation.error ??
              confirmMutation.error ??
              saveDraftMutation.error
            )?.message
          }
        </p>
      )}
    </div>
  )
}
