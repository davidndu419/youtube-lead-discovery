import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import process from 'node:process'

const ref = 'kpiiaivxihdnmalrevxn'
const project = 'youtube-lead-discovery-dev'
const video = 'M7lc1UVf-VE'
const cli = 'node_modules/supabase/dist/supabase.js'
const exec = promisify(execFile)
const ids = [crypto.randomUUID(), crypto.randomUUID()]
async function query(sql, write = false) {
  const { stdout } = await exec(
    process.execPath,
    [cli, 'db', 'query', '--remote=' + ref, write ? '--yes' : '--read-only', sql],
    { timeout: 60000 },
  )
  return JSON.parse(stdout).rows
}
const [context, ...others] =
  await query(`select y.workspace_id,y.connected_by_user_id as actor,c.pause_all,c.pause_scanning,
  (select count(*)::int from public.scan_jobs where status in ('QUEUED','LEASED','DEFERRED','RUNNING','PAUSED')) active_jobs
  from public.youtube_connections y join public.youtube_workload_controls c using(workspace_id)
  join public.workspace_members m on m.workspace_id=y.workspace_id and m.user_id=y.connected_by_user_id and m.role='owner'
  where y.connection_status='CONNECTED' and exists(select from public.quota_projects where active and project_identifier='${project}')`)
assert(
  context && others.length === 0 && !context.pause_all && context.active_jobs === 0,
  'Requires one idle connected DEV workspace and an enabled global workload.',
)
const { workspace_id: ws, actor } = context
for (const id of [ws, actor]) assert.match(id, /^[0-9a-f-]{36}$/i)
const controls = (paused) =>
  `select public.phase2b_control('${ws}','${actor}','scanning',${paused},gen_random_uuid())`
const activeJobs = `workspace_id='${ws}' and correlation_id in ('${ids[0]}','${ids[1]}')`
const count = async () =>
  (
    await query(
      `select count(*)::int total,count(distinct youtube_comment_id)::int distinct_ids from public.comments where workspace_id='${ws}' and youtube_video_id='${video}'`,
    )
  )[0]
const before = await count()
try {
  if (context.pause_scanning) await query(controls(false), true)
  for (const correlation of ids) {
    await query(
      `begin;
      select public.phase2b_queue('${ws}','${actor}','${video}','ONE_TIME',1,'${correlation}');
      update public.scan_jobs set max_attempts=1 where workspace_id='${ws}' and correlation_id='${correlation}';
      commit;`,
      true,
    )
    const deadline = Date.now() + 150000
    let result
    while (Date.now() < deadline) {
      ;[result] =
        await query(`select id,status,pages_completed,comments_fetched,new_comments_inserted,last_error_code,correlation_id
        from public.scan_jobs where workspace_id='${ws}' and correlation_id='${correlation}'`)
      if (result && !['LEASED', 'RUNNING', 'QUEUED'].includes(result.status)) break
      await delay(3000)
    }
    console.info('DEV scan', result)
    assert(
      result &&
        (result.status === 'SUCCEEDED' ||
          (result.status === 'PARTIAL' && result.last_error_code === 'PAGE_LIMIT')),
      'Scan did not complete its bounded page.',
    )
    assert.equal(result.pages_completed, 1)
    assert(result.comments_fetched > 0)
    if (correlation === ids[1])
      assert.equal(
        result.new_comments_inserted,
        0,
        'The repeated page changed or inserted duplicate observations.',
      )
  }
  const after = await count()
  assert.equal(after.total, after.distinct_ids)
  const evidence =
    await query(`select j.correlation_id,r.state,r.reserved_units,r.consumed_units,r.released_units,
    array_agg(u.method_name order by u.created_at) methods,sum(u.charged_estimate)::int charged,count(o.attempt_id)::int successful_outcomes
    from public.scan_jobs j join public.quota_reservations r on r.job_id=j.id join public.api_quota_usage u on u.reservation_id=r.id
    left join public.youtube_quota_outcomes o on o.attempt_id=u.id and o.outcome='SUCCESS' and o.reached_google
    where j.workspace_id='${ws}' and j.correlation_id in ('${ids[0]}','${ids[1]}') group by j.correlation_id,r.id`)
  assert.equal(evidence.length, 2)
  for (const r of evidence) {
    assert.deepEqual(r.methods, ['videos.list', 'commentThreads.list'])
    assert.equal(r.successful_outcomes, 2)
    assert.equal(r.consumed_units, r.charged)
    assert.equal(r.reserved_units, r.consumed_units + r.released_units)
  }
  console.info({ before, after, evidence })
} finally {
  try {
    if (context.pause_scanning) await query(controls(true), true)
  } finally {
    await query(
      `select public.phase2b_cancel('${ws}','${actor}',id) from public.scan_jobs where ${activeJobs} and status in ('QUEUED','LEASED','RUNNING','DEFERRED')`,
      true,
    )
  }
}
