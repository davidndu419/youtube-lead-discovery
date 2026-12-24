// @vitest-environment node
import { expect, it } from 'vitest'
import { reconcilePage } from './reconciliation.ts'
const job = {
  parent: 'top',
  operator: 'owner',
  text: 'hello',
  started: '2026-12-23T12:00:00Z',
  checkpoint: {},
}
const row = {
  id: 'reply-id',
  parent: 'top',
  author: 'owner',
  body: 'hello',
  published: job.started,
}
it('requires exact text, channel, time and top-level parent', () => {
  expect(
    reconcilePage(job, [
      { ...row, author: 'other' },
      { ...row, parent: 'app-reply' },
      { ...row, body: 'Hello' },
      { ...row, published: '2026-12-23T11:00:00Z' },
    ]),
  ).toEqual({ match: undefined, ambiguous: false })
  expect(reconcilePage(job, [row, row])).toEqual({
    match: { id: row.id, published: row.published },
    ambiguous: false,
  })
})
it('carries ambiguous evidence through every page', () => {
  const first = reconcilePage(job, [row])
  const second = reconcilePage({ ...job, checkpoint: first }, [{ ...row, id: 'second' }])
  expect(reconcilePage({ ...job, checkpoint: second }, []).ambiguous).toBe(true)
})
