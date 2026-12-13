// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { videoId, readPage, readVideo } from './scan.ts'
import { YouTubeApiGateway, type Admission, type DispatchContext } from './gateway.ts'

const id = 'abcDEF01234'
const base = {
  videoId: id,
  authorDisplayName: 'Fixture',
  publishedAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  textDisplay: 'Plain fallback',
  likeCount: 0,
}
const top = {
  id: 'thread',
  snippet: { totalReplyCount: 1, topLevelComment: { id: 'parent', snippet: base } },
}
const threads = { items: [top], nextPageToken: 'nextThreads' }
const context: DispatchContext = {
  workspaceId: 'w',
  actorId: 'a',
  correlationId: 'c',
  revision: 'r',
  purpose: 'SCAN',
  scan: { job: 'j', owner: 'o' },
}
const allow: Admission = {
  decision: 'ALLOW',
  code: 'ADMITTED',
  costVersion: 1,
  attemptId: 'attempt',
  resetsAt: 'tomorrow',
}

describe('scan input and provider data', () => {
  it.each([
    'https://youtu.be/' + id,
    'https://m.youtube.com/watch?v=' + id + '&t=1',
    'https://www.youtube.com/shorts/' + id,
    'https://youtube.com/live/' + id,
    'https://youtube.com/embed/' + id,
  ])('normalizes %s', (url) => expect(videoId(url)).toBe(id))
  it.each([
    'https://youtube.com.example/watch?v=' + id,
    'https://youtube.com@elsewhere.test/watch?v=' + id,
    'https://youtube.com/watch?v=' + id + '&v=other',
    'https://youtu.be/no',
    'file://youtube.com/watch?v=' + id,
  ])('rejects %s', (url) => expect(() => videoId(url)).toThrow())
  it('validates returned video identity and availability', () => {
    expect(() => readVideo({ items: [] }, id)).toThrowError(
      expect.objectContaining({ code: 'VIDEO_UNAVAILABLE' }),
    )
    expect(() => readVideo({ items: [{ id: 'another' }] }, id)).toThrow()
    expect(
      readVideo(
        {
          items: [
            {
              id,
              snippet: { title: 'A', channelId: 'C', publishedAt: base.publishedAt },
            },
          ],
        },
        id,
      ).title,
    ).toBe('A')
  })
  it('tracks independent thread and reply cursors, nullable authors, and text', () => {
    const page = readPage(threads, id, {})
    expect(page.rows[0]).toMatchObject({
      author: null,
      parent: null,
      body: 'Plain fallback',
    })
    expect(page.cursor.parents).toEqual([{ id: 'parent', thread: 'thread' }])
    const reply = {
      id: 'reply',
      snippet: { ...base, textOriginal: 'Original', parentId: 'parent' },
    }
    const first = readPage(
      { items: [reply], nextPageToken: 'moreReplies' },
      id,
      page.cursor,
    )
    expect(first.rows[0]).toMatchObject({
      thread: 'thread',
      parent: 'parent',
      body: 'Original',
    })
    expect(first.cursor).toMatchObject({ reply: 'moreReplies', threads: 'nextThreads' })
    expect(readPage({ items: [reply] }, id, first.cursor).cursor).toMatchObject({
      parents: [],
      threads: 'nextThreads',
      reply: null,
    })
    expect(() =>
      readPage(
        { items: [{ ...reply, snippet: { ...reply.snippet, videoId: 'other' } }] },
        id,
        first.cursor,
      ),
    ).toThrow()
    expect(() =>
      readPage({ items: [reply], nextPageToken: 'moreReplies' }, id, first.cursor),
    ).toThrow()
  })
})
describe('scan gateway', () => {
  it.each([
    ['commentsDisabled', 403, 'COMMENTS_DISABLED'],
    ['quotaExceeded', 403, 'PROVIDER_QUOTA_EXHAUSTED'],
    ['rateLimitExceeded', 429, 'PROVIDER_RATE_LIMIT'],
    ['backendError', 503, 'PROVIDER_OUTAGE'],
    ['invalidPageToken', 400, 'INVALID_PAGE_TOKEN'],
  ])('records %s safely', async (reason, status, code) => {
    const ledger = { admit: vi.fn().mockResolvedValue(allow), finish: vi.fn() }
    const transport = vi
      .fn()
      .mockResolvedValue(
        Response.json(
          { error: { errors: [{ reason }] } },
          { status: Number(status), headers: { 'Retry-After': '17' } },
        ),
      )
    const api = new YouTubeApiGateway(ledger, transport)
    await expect(
      api.page(context, async () => 'fixture', id, {}, 2),
    ).rejects.toMatchObject({ code, retryAfter: 17 })
    expect(ledger.admit).toHaveBeenCalledWith(context, 'commentThreads.list')
    expect(ledger.finish).toHaveBeenCalledWith(
      'attempt',
      expect.objectContaining({ code, retryAfter: 17 }),
    )
  })
  it.each(['WORKLOAD_PAUSED', 'DAILY_LIMIT_REACHED'])(
    'stops before transport on %s',
    async (code) => {
      const ledger = {
        admit: vi.fn().mockResolvedValue({ ...allow, decision: 'BLOCK_REQUEST', code }),
        finish: vi.fn(),
      }
      const transport = vi.fn()
      await expect(
        new YouTubeApiGateway(ledger, transport).video(
          context,
          async () => 'fixture',
          id,
        ),
      ).rejects.toMatchObject({ code })
      expect(transport).not.toHaveBeenCalled()
    },
  )
  it('classifies a timed-out request and retains its attempt', async () => {
    const ledger = { admit: vi.fn().mockResolvedValue(allow), finish: vi.fn() }
    const signal = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort())
    try {
      const api = new YouTubeApiGateway(
        ledger,
        vi.fn().mockRejectedValue(new DOMException('timeout', 'TimeoutError')),
      )
      await expect(
        api.page(context, async () => 'fixture', id, {}, 1),
      ).rejects.toMatchObject({ code: 'NETWORK_TIMEOUT' })
      expect(ledger.finish).toHaveBeenCalledWith(
        'attempt',
        expect.objectContaining({ code: 'NETWORK_TIMEOUT', status: null }),
      )
    } finally {
      signal.mockRestore()
    }
  })
  it('uses an API key query parameter without an Authorization header for public reads', async () => {
    const ledger = { admit: vi.fn().mockResolvedValue(allow), finish: vi.fn() }
    const transport = vi.fn().mockResolvedValue(Response.json(threads, { status: 200 }))
    const api = new YouTubeApiGateway(ledger, transport)
    const result = await api.page(
      context,
      { apiKey: async () => 'public-read-key' },
      id,
      {},
      1,
    )
    expect(result.rows).toHaveLength(1)
    const [requestUrl, requestInit] = transport.mock.calls[0] as [string, RequestInit]
    expect(new URL(requestUrl).searchParams.get('key')).toBe('public-read-key')
    expect(requestInit.headers).toBeUndefined()
  })
  it('records keyInvalid errors as GOOGLE_CONFIGURATION_MISSING', async () => {
    const ledger = { admit: vi.fn().mockResolvedValue(allow), finish: vi.fn() }
    const transport = vi
      .fn()
      .mockResolvedValue(
        Response.json({ error: { errors: [{ reason: 'keyInvalid' }] } }, { status: 400 }),
      )
    const api = new YouTubeApiGateway(ledger, transport)
    await expect(
      api.video(context, { apiKey: async () => 'bad-key' }, id),
    ).rejects.toMatchObject({ code: 'GOOGLE_CONFIGURATION_MISSING' })
    expect(ledger.finish).toHaveBeenCalledWith(
      'attempt',
      expect.objectContaining({ code: 'GOOGLE_CONFIGURATION_MISSING', status: 400 }),
    )
  })
})
