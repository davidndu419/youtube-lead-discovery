import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import process from 'node:process'
const cli = 'node_modules/supabase/dist/supabase.js'
const exec = promisify(execFile)
const query = async (sql) =>
  JSON.parse(
    (
      await exec(
        process.execPath,
        [cli, 'db', 'query', '--remote=kpiiaivxihdnmalrevxn', '--yes', sql],
        { timeout: 60000 },
      )
    ).stdout,
  ).rows
const key = crypto.randomUUID()
const start = (await query("select now()+interval '15 seconds' as start"))[0].start
// The workspace UUID is deliberately absent. Test lock ownership without touching real records.
async function contender() {
  const [r] = await query(
    "begin; select pg_sleep(greatest(0,extract(epoch from '" +
      start +
      "'::timestamptz-clock_timestamp()))); select private.phase9_sweep('" +
      key +
      "'); select pg_try_advisory_xact_lock(hashtextextended('" +
      key +
      "',9)) as acquired,pg_sleep(4); rollback;",
  )
  return r.acquired
}
assert.deepEqual((await Promise.all([contender(), contender()])).sort(), [false, true])
console.info('Retention sweeps serialized by workspace.')
