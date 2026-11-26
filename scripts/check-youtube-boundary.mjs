import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const gateway = 'supabase/functions/_shared/youtube/gateway.ts'
const providerPattern =
  /(?:youtube\.googleapis\.com|googleapis\.com\/(?:upload\/)?youtube|youtube\.googleapis|(?:from\s*|import\s*\(|require\s*\()\s*['"][^'"]*(?:googleapis|youtubei\.js|@googleapis\/youtube))/i
const invalid = []

function visit(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name).replaceAll('\\', '/')
    if (entry.isDirectory()) visit(path)
    else if (
      path !== gateway &&
      /\.[cm]?[jt]sx?$/.test(path) &&
      !/\.test\.[jt]sx?$/.test(path) &&
      providerPattern.test(readFileSync(path, 'utf8'))
    )
      invalid.push(path)
  }
}

visit('src')
visit('supabase/functions')
if (invalid.length) {
  console.error(
    `Direct YouTube API transport outside the gateway:\n${invalid.join('\n')}`,
  )
  process.exitCode = 1
} else {
  console.info('YouTube API transport boundary passed.')
}
