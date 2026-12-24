import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import { z } from 'zod'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { useAuth } from '@/features/auth/AuthProvider'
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
  state: z.string().nullable().optional(),
  reason: z.string().nullable().optional(),
  provider: z.string().nullable().optional(),
})
const human = (state: string) => state.toLowerCase().replaceAll('_', ' ')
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
  id,
  follow = false,
  prior = false,
}: {
  id: string
  follow?: boolean
  prior?: boolean
}) {
  const saved = useInbox('composer', draft, id)
  const { capabilities } = useWorkspace()
  if (!capabilities.includes('publishing.manage')) return null
  if (saved.isError) return <p role="alert">Could not load your reply draft.</p>
  if (!saved.data) return <p>Loading reply draft…</p>
  return (
    <Editor
      key={id + String(saved.data.key) + String(saved.data.state)}
      id={id}
      follow={follow}
      prior={prior}
      saved={saved.data}
    />
  )
}
function Editor({
  id,
  follow,
  prior,
  saved,
}: {
  id: string
  follow: boolean
  prior: boolean
  saved: z.infer<typeof draft>
}) {
  const { workspace } = useWorkspace()
  const status = useYouTubeStatus()
  const fresh = follow && saved.state === 'PUBLISHED'
  const [key] = useState(() =>
    fresh ? crypto.randomUUID() : (saved.key ?? crypto.randomUUID()),
  )
  const [text, setText] = useState(fresh ? '' : (saved.text ?? ''))
  const [ack, setAck] = useState(false)
  const cache = useQueryClient()
  const send = useMutation({
    mutationFn: async (publish: boolean) =>
      z.object({ state: z.string() }).parse(
        await youtubeAction(workspace!.id, 'manualReply', {
          id,
          key,
          follow,
          text,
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
  return (
    <Card className="space-y-3 p-4">
      <h2 className="font-semibold">Write reply</h2>
      <label className="block">
        This reply will be published publicly on YouTube.
        <textarea
          className="mt-2 block w-full rounded border p-3"
          rows={4}
          value={text}
          maxLength={10000}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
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
      <div className="flex gap-2">
        <Button disabled={send.isPending} onClick={() => send.mutate(false)}>
          Save draft
        </Button>
        <Button
          disabled={
            !text.trim() ||
            send.isPending ||
            !status.data?.capabilities.reply ||
            status.data.controls.all ||
            status.data.controls.publishing ||
            (prior && !ack)
          }
          onClick={() => send.mutate(true)}
        >
          Publish reply
        </Button>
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
})
const message = z.object({
  id: z.string(),
  sender_type: z.string(),
  authorship: z.string().nullish(),
  original_text: z.string(),
  published_at: z.string(),
  publication_status: z.string(),
})
const notification = z.object({
  id: z.string(),
  title: z.string(),
  display_name: z.string().nullable(),
  campaign: z.string(),
  conversation_id: z.string(),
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
function Timeline({ id, active }: { id: string; active: boolean }) {
  const [offset, set] = useState(0)
  const rows = useInbox('messages', z.array(message), id, offset)
  return (
    <>
      <div className="flex flex-col gap-3">
        {rows.data?.map((m) => (
          <article
            key={m.id}
            className={
              m.sender_type === 'OPERATOR'
                ? 'max-w-[85%] self-end rounded-xl bg-blue-50 p-3'
                : 'max-w-[85%] self-start rounded-xl bg-slate-100 p-3'
            }
          >
            <strong>
              {m.sender_type === 'OPERATOR'
                ? 'You · ' + (m.authorship ?? 'Manual')
                : 'Prospect'}
            </strong>
            <p className="break-words whitespace-pre-wrap">{m.original_text}</p>
            <small>
              {date(m.published_at)} · {human(m.publication_status)}
            </small>
          </article>
        ))}
      </div>
      {rows.error && <p role="alert">{rows.error.message}</p>}
      <Paging size={50} count={rows.data?.length ?? 0} offset={offset} set={set} />
      {active && <ReplyComposer id={id} follow />}
    </>
  )
}
export function Conversations() {
  const { id } = useParams()
  const [offset, set] = useState(0)
  const [search, setSearch] = useState('')
  const rows = useInbox(
    'conversations',
    z.array(conversation),
    id,
    id ? 0 : offset,
    id ? '' : search,
  )
  const read = useMarkRead('conversationRead')
  return (
    <section className="max-w-4xl space-y-4">
      <h1 className="text-3xl font-bold">Conversations</h1>
      {id ? (
        <Link to="/conversations">All conversations</Link>
      ) : (
        <label className="block">
          Search conversations
          <input
            className="ml-2 rounded border p-2"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              set(0)
            }}
          />
        </label>
      )}
      {rows.isLoading && <p>Loading conversations…</p>}
      {rows.error && <p role="alert">{rows.error.message}</p>}
      {rows.data?.length === 0 && <p>No matching public YouTube conversations.</p>}
      {rows.data?.map((row) => (
        <Card className="space-y-2 p-4" key={row.id}>
          <div className="flex items-center gap-2">
            {row.avatar_url && (
              <img
                src={row.avatar_url}
                alt=""
                className="size-9 rounded-full"
                referrerPolicy="no-referrer"
              />
            )}
            <Link className="font-semibold" to={'/conversations/' + row.id}>
              {row.display_name ?? 'YouTube prospect'}
            </Link>
          </div>
          <p>Public YouTube conversation · {human(row.status)}</p>
          <p>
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
          <small>{date(row.last_message_at)}</small>
          {!!row.unread_count && (
            <Button onClick={() => read.mutate(row.id)}>
              Mark {row.unread_count} unread as read
            </Button>
          )}
          {id ? (
            <Timeline id={row.id} active={row.status === 'ACTIVE'} />
          ) : (
            <p>{row.preview}</p>
          )}
        </Card>
      ))}
      {!id && (
        <Paging size={25} count={rows.data?.length ?? 0} offset={offset} set={set} />
      )}
      {read.error && <p role="alert">{read.error.message}</p>}
    </section>
  )
}
export function Notifications() {
  const [offset, set] = useState(0)
  const rows = useInbox('notifications', z.array(notification), undefined, offset)
  const read = useMarkRead('notificationRead')
  return (
    <section className="max-w-3xl space-y-3">
      <h1 className="text-3xl font-bold">Notifications</h1>
      {rows.isLoading && <p>Loading notifications…</p>}
      {rows.error && <p role="alert">{rows.error.message}</p>}
      {rows.data?.length === 0 && <p>No response notifications.</p>}
      {rows.data?.map((n) => (
        <Card key={n.id} className="space-y-2 p-4">
          <Link className="font-semibold" to={'/conversations/' + n.conversation_id}>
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
