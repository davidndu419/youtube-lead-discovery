import { Fragment } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { useDebounced } from '@/lib/useDebounced'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import { z } from 'zod'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { useAuth } from '@/features/auth/AuthProvider'
import {
  languageLabel,
  useTranslationStatus,
} from '@/features/translation/translation-api'
import {
  CommentTranslationBlock,
  OutgoingTranslationPanel,
} from '@/features/translation/TranslationSettingsPage'
import { youtubeAction, useYouTubeStatus } from '@/features/youtube/youtube-api'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'

function useInbox<T>(
  kind: string,
  schema: z.ZodType<T>,
  id?: string,
  offset = 0,
  search = '',
) {
  const { workspace } = useWorkspace()
  const { user } = useAuth()
  return useQuery({
    queryKey: ['inbox', workspace?.id, user?.id, kind, id, offset, search],
    enabled: !!workspace && !!user,
    queryFn: async () =>
      schema.parse(
        await youtubeAction(workspace!.id, 'inbox', { kind, id, offset, search }),
      ),
    refetchInterval: 30000,
    retry: false,
  })
}
const draft = z.object({
  job: z.string().nullable().optional(),
  key: z.string().optional(),
  text: z.string().optional(),
  authorSourceText: z.string().nullable().optional(),
  sourceLanguage: z.string().nullable().optional(),
  targetLanguage: z.string().nullable().optional(),
  translatedText: z.string().nullable().optional(),
  translationProvider: z.string().nullable().optional(),
  translationStatus: z.string().nullable().optional(),
  translationConfirmedAt: z.string().nullable().optional(),
  approvedText: z.string().nullable().optional(),
  useOriginal: z.boolean().nullable().optional(),
  state: z.string().nullable().optional(),
  reason: z.string().nullable().optional(),
  provider: z.string().nullable().optional(),
})
const human = (state: string) =>
  (
    ({
      PUBLICATION_UNKNOWN: 'Checking publication outcome. Do not submit again',
      RECONCILING: 'Checking the public thread',
      WAITING_FOR_RESPONSE: 'Waiting for a response',
      NEEDS_REVIEW: 'Publication uncertain. Check the public thread before trying again',
      PUBLISHED: 'published',
      QUEUED: 'queued for publication',
    }) as Record<string, string>
  )[state] ?? state.toLowerCase().replaceAll('_', ' ')
export function OutreachHistory({ id }: { id: string }) {
  const { workspace } = useWorkspace()
  const { user } = useAuth()
  const history = useQuery({
    queryKey: ['outreach', workspace?.id, user?.id, id],
    enabled: !!workspace,
    queryFn: async () =>
      z
        .object({
          first: z
            .object({
              published_at: z.string(),
              campaign: z.object({ name: z.string() }),
            })
            .nullable(),
          conversations: z.array(
            z.object({
              id: z.string(),
              status: z.string(),
              last_message_at: z.string(),
              campaign: z.object({ name: z.string() }),
            }),
          ),
        })
        .parse(await youtubeAction(workspace!.id, 'personOutreach', { id })),
  })
  if (history.error) return <p role="alert">Could not load outreach history.</p>
  if (!history.data?.first) return null
  return (
    <Card className="space-y-2 p-4">
      <h2 className="font-semibold">Engagement history</h2>
      <p>
        First public reply · {date(history.data.first.published_at)} ·{' '}
        {history.data.first.campaign.name}
      </p>
      {history.data.conversations.map((v) => (
        <p key={v.id}>
          <Link className="text-blue-700" to={'/conversations/' + v.id}>
            {v.campaign.name} · {human(v.status)} · {date(v.last_message_at)}
          </Link>
        </p>
      ))}
    </Card>
  )
}
export function ReplyComposer({
  destination,
  id,
  follow = false,
  prior = false,
  suggestedLanguage,
}: {
  id: string
  follow?: boolean
  prior?: boolean
  destination?: string
  suggestedLanguage?: string | null
}) {
  const saved = useInbox('composer', draft, id)
  const { capabilities } = useWorkspace()
  if (!capabilities.includes('publishing.manage')) return null
  if (saved.isError) return <p role="alert">Could not load your reply draft.</p>
  if (!saved.data) return <p>Loading reply draft…</p>
  return (
    <Editor
      key={id + (saved.data.state ?? 'draft')}
      id={id}
      destination={destination}
      follow={follow}
      prior={prior}
      saved={saved.data}
      suggestedLanguage={suggestedLanguage}
    />
  )
}
function Editor({
  destination,
  id,
  follow,
  prior,
  saved,
  suggestedLanguage,
}: {
  id: string
  follow: boolean
  prior: boolean
  saved: z.infer<typeof draft>
  destination?: string
  suggestedLanguage?: string | null
}) {
  const { workspace } = useWorkspace()
  const status = useYouTubeStatus()
  const tStatus = useTranslationStatus(workspace?.id)
  const fresh = follow && saved.state === 'PUBLISHED'
  const [key] = useState(() =>
    fresh ? crypto.randomUUID() : (saved.key ?? crypto.randomUUID()),
  )
  const [text, setText] = useState(
    fresh ? '' : (saved.authorSourceText ?? saved.text ?? ''),
  )
  const [translationReady, setTranslationReady] = useState({
    finalText: fresh ? '' : (saved.approvedText ?? saved.text ?? ''),
    requiresConfirmation: Boolean(!fresh && saved.translatedText && !saved.useOriginal),
    confirmed: Boolean(
      !fresh && saved.translationConfirmedAt && saved.approvedText && !saved.useOriginal,
    ),
    targetLanguage: saved.targetLanguage ?? '',
  })
  const [review, setReview] = useState<{ text: string; channel: string } | null>(null)
  const [ack, setAck] = useState(false)
  const cache = useQueryClient()
  const outboundText = translationReady.requiresConfirmation
    ? translationReady.finalText
    : text
  const send = useMutation({
    mutationFn: async (publish: boolean) =>
      z.object({ state: z.string() }).parse(
        await youtubeAction(workspace!.id, 'manualReply', {
          id,
          key,
          follow,
          text: outboundText,
          ack,
          publish,
        }),
      ),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['inbox'] }),
  })
  const recheck = useMutation({
    mutationFn: () =>
      youtubeAction(workspace!.id, 'recheckPublication', { id: saved.job }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['inbox'] }),
  })
  if (saved.state && !fresh)
    return (
      <p role="status">
        Reply {human(saved.state)}. {saved.reason && human(saved.reason)} {saved.provider}
        {saved.state === 'NEEDS_REVIEW' && (
          <Button disabled={recheck.isPending} onClick={() => recheck.mutate()}>
            Check the public thread again
          </Button>
        )}
        {recheck.error && <span role="alert">{recheck.error.message}</span>}
      </p>
    )
  const needsConfirmation =
    translationReady.requiresConfirmation && !translationReady.confirmed
  const ready =
    !!outboundText.trim() &&
    !needsConfirmation &&
    !send.isPending &&
    !!status.data?.capabilities.reply &&
    !status.data.controls.all &&
    !status.data.controls.publishing &&
    (!prior || ack)
  return (
    <Card className="space-y-3 p-4">
      <h2 className="font-semibold">Write reply</h2>
      <p className="hint">
        {follow
          ? 'Only you can choose to publish a follow-up.'
          : 'Check the original comment and any earlier outreach first.'}{' '}
        {text !== (saved.authorSourceText ?? saved.text ?? '')
          ? 'Unsaved changes'
          : saved.text
            ? 'Saved draft'
            : ''}
      </p>
      <label className="block">
        This reply will be published publicly on YouTube.
        <textarea
          className="mt-2 block w-full rounded border p-3"
          dir="auto"
          rows={3}
          value={text}
          maxLength={10000}
          onChange={(e) => {
            const next = e.target.value
            setText(next)
            setTranslationReady((prev) => ({
              ...prev,
              finalText: prev.requiresConfirmation ? prev.finalText : next,
              confirmed: prev.requiresConfirmation ? false : true,
            }))
          }}
        />
      </label>
      <OutgoingTranslationPanel
        draftId={key}
        targetId={id}
        follow={follow}
        authorText={text}
        onAuthorTextChange={setText}
        suggestedTargetLanguage={suggestedLanguage}
        sourceLanguage={tStatus.data?.preferredLanguage}
        initialTranslatedText={fresh ? null : saved.translatedText}
        initialTargetLanguage={fresh ? null : saved.targetLanguage}
        initialConfirmed={Boolean(!fresh && saved.translationConfirmedAt)}
        initialUseOriginal={Boolean(saved.useOriginal)}
        onFinalTextReady={setTranslationReady}
      />
      {prior && (
        <label className="block">
          <input
            type="checkbox"
            checked={ack}
            onChange={(e) => setAck(e.target.checked)}
          />{' '}
          I reviewed this person's previous outreach.
        </label>
      )}
      {!status.data?.capabilities.reply && (
        <Link className="text-blue-700" to="/youtube-connection">
          Enable YouTube Replies
        </Link>
      )}
      {status.data && (status.data.controls.publishing || status.data.controls.all) && (
        <p>Publishing is paused in Quota Guard.</p>
      )}
      {needsConfirmation && (
        <p className="text-xs text-amber-800" role="status">
          Confirm the exact translated text above or switch back to your original text
          before publishing.
        </p>
      )}
      <div className="flex gap-2">
        {!translationReady.requiresConfirmation && (
          <Button disabled={send.isPending} onClick={() => send.mutate(false)}>
            Save draft
          </Button>
        )}
        <Dialog.Root
          open={!!review}
          onOpenChange={(open) =>
            setReview(
              open
                ? {
                    text: outboundText,
                    channel: status.data?.connection?.channelId ?? '',
                  }
                : null,
            )
          }
        >
          <Dialog.Trigger asChild>
            <Button
              disabled={!ready || !destination || !status.data?.connection?.channelId}
            >
              Publish reply
            </Button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/50" />
            <Dialog.Content className="panel fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[min(92vw,32rem)] -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-auto [overflow-wrap:anywhere]">
              <Dialog.Title className="text-xl font-bold">
                Publish publicly on YouTube?
              </Dialog.Title>
              <Dialog.Description>
                Anyone can read this reply. Check the channel, destination and final text.
              </Dialog.Description>
              <p>
                Posting as{' '}
                <strong>{status.data?.connection?.title ?? review?.channel}</strong>
              </p>
              <p>{destination}</p>
              <blockquote
                className="rounded-lg bg-slate-100 p-4 whitespace-pre-wrap"
                dir="auto"
              >
                {review?.text}
              </blockquote>
              <div className="lineup">
                <Dialog.Close asChild>
                  <Button variant="secondary">Back to editing</Button>
                </Dialog.Close>
                <Button
                  disabled={
                    !ready ||
                    review?.text !== outboundText ||
                    !review?.channel ||
                    review.channel !== status.data?.connection?.channelId
                  }
                  onClick={() => {
                    setReview(null)
                    send.mutate(true)
                  }}
                >
                  Publish this exact reply
                </Button>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
      {send.data && <p role="status">{human(send.data.state)}</p>}
      {send.error && <p role="alert">{send.error.message}</p>}
    </Card>
  )
}
const conversation = z.object({
  id: z.string(),
  status: z.string(),
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
  campaign: z.string(),
  video: z.string(),
  parent: z.string(),
  preview: z.string().nullable(),
  unread_count: z.number(),
  last_message_at: z.string(),
  prospect_language: z.string().nullish(),
  expected_prospect_language: z.string().nullish(),
  preferred_reply_language: z.string().nullish(),
})
const message = z.object({
  id: z.string(),
  sender_type: z.string(),
  authorship: z.string().nullish(),
  original_text: z.string(),
  published_text: z.string().nullish(),
  language_code: z.string().nullish(),
  detected_language_code: z.string().nullish(),
  language_detection_source: z.string().nullish(),
  language_override: z.string().nullish(),
  translation_text: z.string().nullish(),
  translation_language: z.string().nullish(),
  translation_provider: z.string().nullish(),
  author_source_text: z.string().nullish(),
  author_source_language: z.string().nullish(),
  translation_edited_by_user: z.boolean().optional(),
  published_at: z.string(),
  publication_status: z.string(),
})
const notification = z.object({
  id: z.string(),
  title: z.string(),
  display_name: z.string().nullable(),
  campaign: z.string().nullable(),
  conversation_id: z.string().nullable(),
  read_at: z.string().nullable(),
  created_at: z.string(),
})
const date = (value: string) => new Date(value).toLocaleString()
function Paging({
  size,
  count,
  offset,
  set,
}: {
  size: number
  count: number
  offset: number
  set: (n: number) => void
}) {
  return (
    <div className="flex gap-3">
      {offset > 0 && <Button onClick={() => set(offset - size)}>Previous page</Button>}
      {count === size && <Button onClick={() => set(offset + size)}>Next page</Button>}
    </div>
  )
}
function useMarkRead(kind: string) {
  const { workspace } = useWorkspace()
  const cache = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => youtubeAction(workspace!.id, 'inbox', { id, kind }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['inbox'] }),
  })
}
function Timeline({
  destination,
  id,
  active,
  suggestedLanguage,
}: {
  id: string
  active: boolean
  destination?: string
  suggestedLanguage?: string | null
}) {
  const { workspace } = useWorkspace()
  const tStatus = useTranslationStatus(workspace?.id)
  const preferredLanguage = tStatus.data?.preferredLanguage ?? 'en'
  const translationEnabled = Boolean(tStatus.data?.enabled && !tStatus.data?.paused)
  const [showTranslations, setShowTranslations] = useState(true)
  const [offset, set] = useState(0)
  const rows = useInbox('messages', z.array(message), id, offset)
  return (
    <>
      {translationEnabled && (
        <div className="flex items-center justify-end gap-2 text-xs">
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={showTranslations}
              onChange={(e) => setShowTranslations(e.target.checked)}
            />{' '}
            Show available translations ({languageLabel(preferredLanguage)})
          </label>
        </div>
      )}
      <div
        className="timeline flex flex-col gap-3"
        aria-label="Public messages"
        role="region"
      >
        {rows.data?.length === 0 && (
          <p>Source messages are unavailable or have expired.</p>
        )}
        {rows.data?.map((m, i, all) => (
          <Fragment key={m.id}>
            {(!i ||
              new Date(all[i - 1]!.published_at).toDateString() !==
                new Date(m.published_at).toDateString()) && (
              <time className="hint self-center" dateTime={m.published_at}>
                {new Date(m.published_at).toLocaleDateString()}
              </time>
            )}
            <article
              dir="auto"
              key={m.id}
              className={
                m.sender_type === 'OPERATOR'
                  ? 'max-w-[85%] self-end rounded-xl bg-blue-50 p-3'
                  : 'max-w-[85%] self-start rounded-xl bg-white p-3'
              }
            >
              <strong>
                {m.sender_type === 'OPERATOR'
                  ? 'You · ' + (m.authorship ?? 'Manual')
                  : 'Prospect'}
              </strong>
              {m.sender_type === 'CONTACT' && showTranslations ? (
                <CommentTranslationBlock
                  entityType="conversation_message"
                  entityId={m.id}
                  originalText={m.original_text}
                  languageCode={m.language_code}
                  detectionSource={m.language_detection_source}
                  cachedTranslation={
                    m.translation_text
                      ? {
                          id: m.id,
                          text: m.translation_text,
                          sourceLanguage: m.language_code ?? 'und',
                          targetLanguage: m.translation_language ?? preferredLanguage,
                          provider: m.translation_provider ?? 'deepl_free',
                          model: 'cached',
                          status: 'COMPLETED',
                        }
                      : null
                  }
                  preferredLanguage={preferredLanguage}
                  translationEnabled={translationEnabled}
                />
              ) : (
                <>
                  <p className="break-words whitespace-pre-wrap">
                    {m.published_text ?? m.original_text}
                  </p>
                  {m.sender_type === 'OPERATOR' &&
                    m.author_source_text &&
                    m.author_source_text !== (m.published_text ?? m.original_text) && (
                      <p className="mt-1 text-xs text-slate-600">
                        Author composition ({languageLabel(m.author_source_language)}):{' '}
                        {m.author_source_text}
                        {m.translation_edited_by_user ? ' · Translation edited' : ''}
                      </p>
                    )}
                </>
              )}
              <small>
                {date(m.published_at)} · {human(m.publication_status)}
              </small>
            </article>
          </Fragment>
        ))}
      </div>
      {rows.error && (
        <p role="alert">
          Messages could not load.{' '}
          <Button onClick={() => void rows.refetch()}>Retry</Button>
        </p>
      )}
      <Paging size={50} count={rows.data?.length ?? 0} offset={offset} set={set} />
      {active && (
        <ReplyComposer
          destination={destination}
          id={id}
          follow
          suggestedLanguage={suggestedLanguage}
        />
      )}
    </>
  )
}
export function Conversations() {
  const { id } = useParams()
  const [offset, set] = useState(0)
  const [search, setSearch] = useState('')
  const [unread, filter] = useState(false)
  const settled = useDebounced(search)
  const list = useInbox(
    'conversations',
    z.array(conversation),
    undefined,
    offset,
    settled,
  )
  const detail = useInbox(
    'conversations',
    z.array(conversation),
    id,
    id ? 0 : offset,
    id ? '' : settled,
  )
  const read = useMarkRead('conversationRead')
  const row = id ? detail.data?.find((x) => x.id === id) : undefined
  const visible = list.data?.filter((x) => !unread || x.unread_count)
  return (
    <section className="stack">
      <div>
        <h1>Conversations</h1>
        <p className="hint">
          These are public YouTube threads. A conversation starts when the same person
          responds after your first reply.
        </p>
      </div>
      <div className={'split ' + (id ? 'show-thread' : 'show-list')}>
        <aside aria-label="Conversation list">
          <div className="space-y-3 p-4">
            <input
              aria-label="Search conversations"
              type="search"
              placeholder="Search conversations"
              className="w-full"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                set(0)
              }}
            />
            <label className="lineup">
              <input
                type="checkbox"
                checked={unread}
                onChange={(e) => filter(e.target.checked)}
              />
              Unread on this page
            </label>
          </div>
          {list.isLoading && <p role="status">Loading conversations…</p>}
          {list.error && (
            <Button onClick={() => void list.refetch()}>
              Retry loading conversations
            </Button>
          )}
          {visible?.length === 0 && (
            <p className="p-4">
              No matching public YouTube conversations. Check your filters or{' '}
              <Link to="/potential-engagements">review engagements</Link>.
            </p>
          )}
          {visible?.map((x) => (
            <Link
              key={x.id}
              to={'/conversations/' + x.id}
              className="entry"
              aria-label={x.display_name ?? 'YouTube prospect'}
              aria-current={id === x.id ? 'page' : undefined}
            >
              <div className="lineup">
                {x.avatar_url ? (
                  <img
                    loading="lazy"
                    src={x.avatar_url}
                    alt=""
                    className="size-9 rounded-full"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="chip">{(x.display_name ?? '?').slice(0, 1)}</span>
                )}
                <strong>{x.display_name ?? 'YouTube prospect'}</strong>
                {!!x.unread_count && (
                  <b className="rounded-full bg-indigo-700 px-2 text-white">
                    {x.unread_count}
                  </b>
                )}
              </div>
              <span dir="auto">
                {id === x.id ? 'Open thread' : (x.preview ?? 'Preview unavailable')}
              </span>
              <small>
                {human(x.status)} · {date(x.last_message_at)}
              </small>
            </Link>
          ))}
          <Paging size={25} count={list.data?.length ?? 0} offset={offset} set={set} />
        </aside>
        <div className="thread">
          {!id ? (
            <div className="m-auto max-w-sm px-6 py-24 text-center">
              <span className="eyebrow">Public replies</span>
              <h2>Choose a conversation</h2>
              <p className="hint">
                Select a name to see the thread, review earlier messages and prepare your
                response.
              </p>
            </div>
          ) : (
            <>
              <Link className="block p-4" to="/conversations">
                ← All conversations
              </Link>
              {detail.isLoading && <p role="status">Loading thread…</p>}
              {detail.error && (
                <Button onClick={() => void detail.refetch()}>
                  Retry opening this thread
                </Button>
              )}
              {!row && detail.data && (
                <p role="status">
                  This thread is unavailable. Choose another conversation.
                </p>
              )}
              {row && (
                <>
                  <header className="space-y-1 border-b px-5 pb-4">
                    <h2>{row.display_name ?? 'YouTube prospect'}</h2>
                    <p>Public YouTube conversation · {human(row.status)}</p>
                    <p className="hint">
                      {row.campaign} ·{' '}
                      <a
                        href={
                          'https://www.youtube.com/watch?v=' +
                          encodeURIComponent(row.video) +
                          '&lc=' +
                          encodeURIComponent(row.parent)
                        }
                      >
                        View video and thread
                      </a>
                    </p>
                    {!!row.unread_count && (
                      <Button
                        variant="secondary"
                        disabled={read.isPending}
                        onClick={() => read.mutate(row.id)}
                      >
                        Mark {row.unread_count} unread as read
                      </Button>
                    )}
                  </header>
                  <Timeline
                    key={row.id}
                    id={row.id}
                    destination={
                      row.campaign + ' · ' + row.video + ' · Thread ' + row.parent
                    }
                    active={row.status === 'ACTIVE'}
                    suggestedLanguage={
                      row.preferred_reply_language ??
                      (row.prospect_language && row.prospect_language !== 'und'
                        ? row.prospect_language
                        : row.expected_prospect_language)
                    }
                  />
                </>
              )}
            </>
          )}
          {read.error && <p role="alert">Could not mark this thread read. Try again.</p>}
        </div>
      </div>
    </section>
  )
}
export function Notifications() {
  const [offset, set] = useState(0)
  const [unread, filter] = useState(false)
  const rows = useInbox('notifications', z.array(notification), undefined, offset)
  const read = useMarkRead('notificationRead')
  return (
    <section className="max-w-3xl space-y-3">
      <h1 className="text-3xl font-bold">Notifications</h1>
      <div className="pagehead">
        <label className="lineup">
          <input
            type="checkbox"
            checked={unread}
            onChange={(e) => filter(e.target.checked)}
          />
          Unread on this page
        </label>
        <Link to="/settings#publishing">Notification preferences</Link>
      </div>
      {rows.isLoading && <p>Loading notifications…</p>}
      {rows.error && <p role="alert">{rows.error.message}</p>}
      {rows.data?.length === 0 && (
        <p>No notifications. New replies and operational updates will appear here.</p>
      )}
      {unread && !!rows.data?.length && rows.data.every((n) => n.read_at) && (
        <p>All caught up on this page.</p>
      )}
      {rows.data
        ?.filter((n) => !unread || !n.read_at)
        .map((n) => (
          <Card key={n.id} className="space-y-2 p-4">
            <Link
              className="font-semibold"
              to={n.conversation_id ? '/conversations/' + n.conversation_id : '/settings'}
            >
              {n.title}
            </Link>
            <p>
              {n.display_name} · {n.campaign} · {date(n.created_at)}
            </p>
            {n.read_at ? (
              <small>Read</small>
            ) : (
              <Button onClick={() => read.mutate(n.id)}>Mark as read</Button>
            )}
          </Card>
        ))}
      {read.error && <p role="alert">{read.error.message}</p>}
      <Paging size={25} count={rows.data?.length ?? 0} offset={offset} set={set} />
    </section>
  )
}
