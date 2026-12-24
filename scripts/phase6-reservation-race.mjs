import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import process from 'node:process'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const cli = 'node_modules/supabase/dist/supabase.js'
const target = '--remote=kpiiaivxihdnmalrevxn'
const { stdout } = await exec(process.execPath, [
  cli,
  'db',
  'query',
  target,
  '--read-only',
  "select clock_timestamp()+interval '15 seconds' as start",
])
const start = new Date(JSON.parse(stdout).rows[0].start).toISOString()
// Two independent Cloud database sessions reserve against the same project.
// Setup is uncommitted and scoped to different synthetic workspaces. The losing
// transaction must reach the reservation lock and time out inside that RPC.
async function contender() {
  const sql =
    readFileSync('tests/integration/phase6.sql', 'utf8').split(
      " assert public.phase6_worker(token,'reserve'",
    )[0] +
    `perform pg_sleep(greatest(0,extract(epoch from '${start}'::timestamptz-clock_timestamp()))); perform set_config('lock_timeout','750ms',true); begin assert public.phase6_worker(token,'reserve','{"provider":"Gemini"}')='true'; exception when lock_not_available then raise exception 'PHASE6_COMPETING_RESERVATION_BLOCKED'; end; perform pg_sleep(3); end $$; rollback;`
  try {
    await exec(process.execPath, [cli, 'db', 'query', target, '--yes', sql], {
      timeout: 45000,
    })
    return 'reserved'
  } catch (e) {
    if (
      (String(e.stdout) + String(e.stderr)).includes(
        'P0001: PHASE6_COMPETING_RESERVATION_BLOCKED',
      ) ||
      (String(e.stdout) + String(e.stderr)).includes(
        'ERROR:  PHASE6_COMPETING_RESERVATION_BLOCKED',
      )
    )
      return 'blocked'
    // Match the database error message, never the command text echoed by Node.
    if (
      /(?:message|ERROR)[^\n]{0,200}PHASE6_COMPETING_RESERVATION_BLOCKED/.test(
        String(e.stdout) + String(e.stderr),
      )
    )
      return 'blocked'
    throw new Error(
      'Concurrent fixture did not reach its expected lock outcome. ' +
        String(e.stderr).slice(-1200),
    )
  }
}
const result = await Promise.all([contender(), contender()])
assert.deepEqual(result.sort(), ['blocked', 'reserved'])
console.info(
  'Two Cloud DEV transactions contended inside phase6_worker. One acquired the reservation and the competing transaction blocked. Both fixtures rolled back.',
)
