type Evidence = { id: string; published: string }
type Reply = Evidence & { parent: string | null; author: string | null; body: string }
type Checkpoint = { match?: Evidence; ambiguous?: boolean }

export function reconcilePage(
  job: {
    parent: string
    operator: string
    text: string
    started: string
    checkpoint: Checkpoint
  },
  rows: Reply[],
) {
  let match = job.checkpoint.match
  let ambiguous = job.checkpoint.ambiguous ?? false
  const start = Date.parse(job.started)
  for (const row of rows) {
    const time = Date.parse(row.published)
    if (
      row.author === job.operator &&
      row.parent === job.parent &&
      row.body.normalize('NFC') === job.text.normalize('NFC') &&
      time >= start - 5000 &&
      time <= start + 120000
    ) {
      if (match && match.id !== row.id) ambiguous = true
      match = { id: row.id, published: row.published }
    }
  }
  return { match, ambiguous }
}
