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
  const sql = `begin;
  set local lock_timeout='750ms';
  do $$
  declare actor uuid:=gen_random_uuid(); ws uuid; job uuid; worker uuid:=gen_random_uuid(); hold jsonb;
  begin
    insert into auth.users(id,email) values(actor,actor||'@phase2b.invalid');
    select initial_workspace_id into strict ws from public.user_profiles where user_id=actor;
    perform public.phase2a_controls(ws,actor,false,false,true,true,gen_random_uuid());
    job:=public.phase2b_queue(ws,actor,'abcDEF01234','ONE_TIME',1,gen_random_uuid());
    perform public.phase2b_claim(job,ws,worker);
    perform pg_sleep(greatest(0,extract(epoch from '${start}'::timestamptz-clock_timestamp())));
    begin
      hold:=public.phase2b_reserve(job,worker,'youtube-lead-discovery-dev');
    exception when lock_not_available then raise exception 'PHASE2B_COMPETING_RESERVATION_BLOCKED';
    end;
    if hold->>'id' is null then raise exception 'Could not reserve fixture units'; end if;
    perform pg_sleep(3);
  end $$;
  rollback;`
  try {
    await exec(process.execPath, [cli, 'db', 'query', target, '--yes', sql], {
      timeout: 45000,
    })
    return 'reserved'
  } catch (e) {
    if (
      (String(e.stdout) + String(e.stderr)).includes(
        'P0001: PHASE2B_COMPETING_RESERVATION_BLOCKED',
      ) ||
      (String(e.stdout) + String(e.stderr)).includes(
        'ERROR:  PHASE2B_COMPETING_RESERVATION_BLOCKED',
      )
    )
      return 'blocked'
    // Match the database error message, never the command text echoed by Node.
    if (
      /(?:message|ERROR)[^\n]{0,200}PHASE2B_COMPETING_RESERVATION_BLOCKED/.test(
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
  'Two Cloud DEV transactions contended inside phase2b_reserve. One acquired the reservation and the competing transaction blocked. Both fixtures rolled back.',
)
