import { readdir, readFile } from 'node:fs/promises'
import { extname, join, relative } from 'node:path'

const root = process.cwd()
const excludedDirectories = new Set([
  '.git',
  'coverage',
  'node_modules',
  'playwright-report',
  'test-results',
])
const textExtensions = new Set([
  '',
  '.css',
  '.env',
  '.html',
  '.js',
  '.json',
  '.jsonc',
  '.jsx',
  '.md',
  '.mjs',
  '.sql',
  '.toml',
  '.ts',
  '.tsx',
  '.txt',
  '.yaml',
  '.yml',
])
const credentialPatterns = [
  ['private key', /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g],
  ['AWS access key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g],
  ['OpenAI-style secret', /\bsk-[A-Za-z0-9_-]{32,}\b/g],
  ['Slack token', /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/g],
  ['Supabase secret key', /\bsb_secret_[A-Za-z0-9_-]{20,}\b/g],
  ['JWT', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g],
]

async function collectFiles(directory) {
  const files = []

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && excludedDirectories.has(entry.name)) continue

    const path = join(directory, entry.name)

    if (entry.isDirectory()) {
      files.push(...(await collectFiles(path)))
    } else if (entry.isFile() && textExtensions.has(extname(entry.name).toLowerCase())) {
      files.push(path)
    }
  }

  return files
}

const findings = []

for (const path of await collectFiles(root)) {
  const content = await readFile(path, 'utf8')

  for (const [label, pattern] of credentialPatterns) {
    pattern.lastIndex = 0

    for (const match of content.matchAll(pattern)) {
      const line = content.slice(0, match.index).split('\n').length
      findings.push(`${relative(root, path)}:${line} (${label})`)
    }
  }
}

if (findings.length > 0) {
  console.error(`Credential-pattern scan failed:\n${findings.join('\n')}`)
  process.exit(1)
}

console.log('Credential-pattern scan passed: no credential-shaped values found.')
