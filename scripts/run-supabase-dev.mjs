import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const commands = {
  'migrations:list': ['migration', 'list'],
  'migrations:dry-run': ['db', 'push', '--dry-run'],
  'migrations:deploy': ['db', 'push', '--yes'],
  'types:generate': ['gen', 'types', 'typescript'],
}

const commandName = process.argv[2]
const command = commands[commandName]

if (!command) {
  console.error(`Unknown Supabase DEV command: ${commandName ?? '(missing)'}`)
  process.exit(2)
}

const projectRef = process.env.SUPABASE_DEV_PROJECT_REF

if (!projectRef || !/^[a-z0-9]{20}$/.test(projectRef)) {
  console.error(
    'Set SUPABASE_DEV_PROJECT_REF to the verified 20-character Supabase Cloud DEV project ref.',
  )
  process.exit(2)
}

const isTypeGeneration = commandName === 'types:generate'
const supabaseArguments = isTypeGeneration
  ? [...command, `--project-id=${projectRef}`, '--schema', 'public']
  : [...command, `--remote=${projectRef}`]
const result =
  process.platform === 'win32'
    ? spawnSync(
        process.env.ComSpec ?? 'cmd.exe',
        ['/d', '/s', '/c', ['supabase.cmd', ...supabaseArguments].join(' ')],
        isTypeGeneration ? { encoding: 'utf8' } : { stdio: 'inherit' },
      )
    : spawnSync(
        'supabase',
        supabaseArguments,
        isTypeGeneration ? { encoding: 'utf8' } : { stdio: 'inherit' },
      )

if (result.error) {
  console.error(result.error.message)
  process.exit(1)
}

if (isTypeGeneration && result.status === 0) {
  mkdirSync('src/types', { recursive: true })
  writeFileSync('src/types/database.generated.ts', result.stdout, 'utf8')
  console.info(
    'Generated src/types/database.generated.ts from the explicit Cloud DEV project.',
  )
}

if (isTypeGeneration && result.status !== 0 && result.stderr) {
  console.error(result.stderr)
}

process.exit(result.status ?? 1)
