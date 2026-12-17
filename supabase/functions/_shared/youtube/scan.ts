import { YouTubeError } from './errors.ts'

export function videoId(raw: unknown) {
  try {
    if (typeof raw !== 'string' || raw.length > 2048) throw Error()
    const url = new URL(raw)
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.port ||
      url.username ||
      url.password
    )
      throw Error()
    let id: string | null = null
    if (url.hostname === 'youtu.be') id = /^\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? null
    if (
      ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(
        url.hostname,
      )
    ) {
      if (url.pathname === '/watch' && url.searchParams.getAll('v').length === 1)
        id = url.searchParams.get('v')
      else id = /^\/(?:embed|shorts|live)\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? null
    }
    if (!id || !/^[a-zA-Z0-9_-]{11}$/.test(id)) throw Error()
    return id
  } catch {
    throw new YouTubeError('INVALID_REQUEST')
  }
}

function malformed(): never {
  throw new YouTubeError('UNEXPECTED_RESPONSE')
}
function record(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return malformed()
  return value as Record<string, unknown>
}
function string(value: unknown) {
  return typeof value === 'string' && value.length ? value : malformed()
}
function date(value: unknown) {
  const text = string(value)
  return Number.isFinite(Date.parse(text)) ? text : malformed()
}
function items(body: unknown) {
  const data = record(body)
  if (!Array.isArray(data.items)) return malformed()
  return data.items.map(record)
}
export function readVideo(body: unknown, video: string) {
  const list = items(body)
  if (!list.length) throw new YouTubeError('VIDEO_UNAVAILABLE')
  if (list.length !== 1 || list[0].id !== video) return malformed()
  const snippet = record(list[0].snippet)
  return {
    title: string(snippet.title),
    channel: string(snippet.channelId),
    ...(typeof snippet.channelTitle === 'string' && {
      channelTitle: snippet.channelTitle,
    }),
    ...(!!snippet.thumbnails &&
      typeof snippet.thumbnails === 'object' &&
      'default' in snippet.thumbnails &&
      typeof snippet.thumbnails.default === 'object' &&
      snippet.thumbnails.default &&
      'url' in snippet.thumbnails.default &&
      typeof snippet.thumbnails.default.url === 'string' &&
      snippet.thumbnails.default.url.startsWith('https://i.ytimg.com/') && {
        thumbnail: snippet.thumbnails.default.url,
      }),
    published: date(snippet.publishedAt),
  }
}

export type Parent = { id: string; thread: string }
export type Cursor = {
  threads?: string | null
  threadsDone?: boolean
  parents?: Parent[]
  reply?: string | null
}
export function readPage(body: unknown, video: string, cursor: Cursor) {
  const parent = cursor.parents?.[0]
  const pending = [...(cursor.parents ?? [])]
  const token = record(body).nextPageToken
  const next = token === undefined ? null : string(token)
  if (next && next === (parent ? cursor.reply : cursor.threads)) return malformed()
  const rows = items(body).map((item) => {
    const thread = parent?.thread ?? string(item.id)
    const threadSnippet = record(item.snippet)
    const comment = parent ? item : record(threadSnippet.topLevelComment)
    const id = string(comment.id)
    const s = record(comment.snippet)
    if (s.videoId !== video || (parent ? s.parentId !== parent.id : s.parentId != null))
      return malformed()
    if (!parent) {
      if (
        typeof threadSnippet.totalReplyCount !== 'number' ||
        !Number.isSafeInteger(threadSnippet.totalReplyCount) ||
        threadSnippet.totalReplyCount < 0
      )
        return malformed()
      if (threadSnippet.totalReplyCount > 0) pending.push({ id, thread })
    }
    // For public comments Google may supply only textDisplay. Request plainText.
    const text = s.textOriginal ?? s.textDisplay
    if (
      typeof text !== 'string' ||
      typeof s.likeCount !== 'number' ||
      !Number.isSafeInteger(s.likeCount) ||
      s.likeCount < 0
    )
      return malformed()
    return {
      id,
      thread,
      parent: parent?.id ?? null,
      author: s.authorChannelId ? string(record(s.authorChannelId).value) : null,
      name: s.authorDisplayName == null ? null : string(s.authorDisplayName),
      body: text,
      published: date(s.publishedAt),
      updated: date(s.updatedAt),
      likes: s.likeCount,
    }
  })
  if (parent && !next) pending.shift()
  return {
    rows,
    cursor: parent
      ? { ...cursor, parents: pending, reply: next }
      : { parents: pending, threads: next, threadsDone: !next, reply: null },
  }
}
