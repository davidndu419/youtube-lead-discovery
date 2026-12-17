import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import process from 'node:process'

const exec = promisify(execFile)
async function query(sql, write = false) {
  const { stdout } = await exec(
    process.execPath,
    [
      'node_modules/supabase/dist/supabase.js',
      'db',
      'query',
      '--remote=kpiiaivxihdnmalrevxn',
      write ? '--yes' : '--read-only',
      sql,
    ],
    { timeout: 60000 },
  )
  return JSON.parse(stdout).rows
}
// Reuse only this workspace's previously gateway-validated operator video.
// The hosted draft test separately exercises authenticated attachment and videos.list.
const [ctx, ...rest] =
  await query(`select y.workspace_id ws,y.connected_by_user_id actor,w.pause_scanning from public.youtube_connections y
  join public.youtube_workload_controls w using(workspace_id)
  join public.workspace_members m on m.workspace_id=y.workspace_id and m.user_id=y.connected_by_user_id and m.role='owner'
  where y.connection_status='CONNECTED' and not w.pause_all
  and exists(select from public.campaign_videos where workspace_id=y.workspace_id and campaign_id is null and youtube_video_id='M7lc1UVf-VE' and video_title is not null)
  and not exists(select from public.campaigns where status='ACTIVE' and workspace_id=y.workspace_id)
  and not exists(select from public.scan_jobs where workspace_id=y.workspace_id and status in ('QUEUED','RUNNING','DEFERRED','LEASED','PAUSED'))`)
assert(
  ctx && !rest.length,
  'Expected one idle connected DEV workspace with a validated operator video.',
)
for (const id of [ctx.ws, ctx.actor]) assert.match(id, /^[0-9a-f-]{36}$/i)
const once = crypto.randomUUID(),
  continuous = crypto.randomUUID()
function action(id, op, input = "'{}'::jsonb") {
  return `select public.phase3_action('${ctx.ws}','${ctx.actor}',gen_random_uuid(),'${id}','${op}',${input})`
}
const control = (paused) =>
  `select public.phase2b_control('${ctx.ws}','${ctx.actor}','scanning',${paused},gen_random_uuid())`
async function setup(id, mode) {
  const options = JSON.stringify({
    name: 'Phase 3 bounded DEV acceptance',
    mode,
    interval: mode === 'CONTINUOUS' ? 15 : null,
  })
  await query(
    `begin; ${action(id, 'create', "'" + options + "'::jsonb")};
    update public.campaigns set max_pages_per_scan=1 where id='${id}';
    ${action(
      id,
      'add',
      `(select jsonb_build_object('video',youtube_video_id,'title',video_title,'published',published_at,'channel',video_channel_id)
    from public.campaign_videos where workspace_id='${ctx.ws}' and campaign_id is null and youtube_video_id='M7lc1UVf-VE')`,
    )}; commit;`,
    true,
  )
}
async function until(id, count) {
  const deadline = Date.now() + 220000
  while (Date.now() < deadline) {
    const jobs = await query(
      `select status,last_error_code,pages_completed,comments_fetched,new_comments_inserted from public.scan_jobs where campaign_id='${id}' order by created_at`,
    )
    if (
      jobs.length === count &&
      jobs.every(
        (j) =>
          j.status === 'SUCCEEDED' ||
          (j.status === 'PARTIAL' && j.last_error_code === 'PAGE_LIMIT'),
      )
    ) {
      console.info('Campaign scan results', jobs)
      assert(jobs.every((j) => j.pages_completed === 1 && j.comments_fetched > 0))
      return jobs
    }
    if (jobs.some((j) => ['FAILED', 'CANCELLED', 'DEFERRED'].includes(j.status)))
      throw Error('Scan needs attention: ' + JSON.stringify(jobs))
    await delay(3500)
  }
  throw Error('Timed out waiting for bounded jobs')
}
try {
  if (ctx.pause_scanning) await query(control(false), true)
  if (!process.argv.includes('--continuous-only')) {
    await setup(once, 'ONE_TIME')
    await query(action(once, 'start'), true)
    await until(once, 1)
    await query(action(once, 'scanNow'), true)
    const jobs = await until(once, 2)
    assert.equal(jobs[1].new_comments_inserted, 0)
  }
  const [counts] = await query(
    `select count(*)::int total,count(distinct youtube_comment_id)::int unique_count from public.comments where workspace_id='${ctx.ws}' and youtube_video_id='M7lc1UVf-VE'`,
  )
  assert.equal(counts.total, counts.unique_count)
  await setup(continuous, 'CONTINUOUS')
  await query(action(continuous, 'start'), true)
  await until(continuous, 1)
  const [schedule] = await query(
    `select next_scan_at is not null as scheduled from public.campaign_videos where campaign_id='${continuous}'`,
  )
  assert(schedule.scheduled)
  await query(action(continuous, 'pause'), true)
  await query(action(continuous, 'resume'), true)
  await query(
    `update public.campaign_videos set next_scan_at=now() where campaign_id='${continuous}'`,
    true,
  )
  await until(continuous, 2)
  const [reservation] =
    await query(`select sum(r.reserved_units)::int reserved,sum(r.consumed_units)::int consumed,sum(r.released_units)::int released
    from public.quota_reservations r join public.scan_jobs j on j.id=r.job_id where j.campaign_id in ('${once}','${continuous}')`)
  assert.equal(reservation.consumed, process.argv.includes('--continuous-only') ? 4 : 8)
  console.info('Workspace comment uniqueness', counts, 'Reservations', reservation)
} finally {
  for (const id of [once, continuous]) {
    if ((await query(`select id from public.campaigns where id='${id}'`)).length)
      await query(action(id, 'stop'), true)
  }
  if (ctx.pause_scanning) await query(control(true), true)
}
