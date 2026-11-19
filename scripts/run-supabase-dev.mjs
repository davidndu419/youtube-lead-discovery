import { spawnSync } from 'node:child_process'

const commands = {
  'migrations:list': ['migration', 'list'],
  'migrations:dry-run': ['db', 'push', '--dry-run'],
  'migrations:deploy': ['db', 'push'],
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

const supabaseArguments = [...command, `--remote=${projectRef}`]
const result =
  process.platform === 'win32'
    ? spawnSync(
        process.env.ComSpec ?? 'cmd.exe',
        ['/d', '/s', '/c', ['supabase.cmd', ...supabaseArguments].join(' ')],
        { stdio: 'inherit' },
      )
    : spawnSync('supabase', supabaseArguments, { stdio: 'inherit' })

if (result.error) {
  console.error(result.error.message)
  process.exit(1)
}

process.exit(result.status ?? 1)
