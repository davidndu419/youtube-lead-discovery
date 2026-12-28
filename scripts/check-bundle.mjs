import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
const html = readFileSync('dist/index.html', 'utf8')
let initial = 0,
  total = 0,
  compressed = 0,
  largest = 0
for (const name of readdirSync('dist/assets').filter((n) => n.endsWith('.js'))) {
  const data = readFileSync('dist/assets/' + name)
  total += data.length
  largest = Math.max(largest, data.length)
  if (html.includes('/assets/' + name)) {
    initial += data.length
    compressed += gzipSync(data).length
  }
}
console.log({ total, largest, initial, compressed })
assert.ok(initial > 0 && initial <= 740000, 'Initial JS budget exceeded or entry missing')
assert.ok(compressed <= 220000, 'Initial gzip budget exceeded')
assert.ok(largest < 500000, 'Individual JS budget exceeded')
