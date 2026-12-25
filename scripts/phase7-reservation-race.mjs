import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import process from 'node:process'
import { promisify } from 'node:util'
import { createClient } from '@supabase/supabase-js'

try {
  process.loadEnvFile?.('.env')
} catch {
  // CI provides environment directly.
}

const exec = promisify(execFile)
const cli = 'node_modules/supabase/dist/supabase.js'
const expectedProjectRef = process.env.SUPABASE_DEV_PROJECT_REF ?? 'kpiiaivxihdnmalrevxn'
const target = `--remote=${expectedProjectRef}`
const supabaseUrl = process.env.VITE_SUPABASE_URL
let serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || new URL(supabaseUrl).hostname.split('.')[0] !== expectedProjectRef) {
  throw new Error('VITE_SUPABASE_URL does not match SUPABASE_DEV_PROJECT_REF.')
}

if (!serviceRoleKey) {
  const args = [
    'supabase',
    'projects',
    'api-keys',
    target,
    '--reveal',
    '--output',
    'json',
  ]
  const res =
    process.platform === 'win32'
      ? spawnSync(
          process.env.ComSpec ?? 'cmd.exe',
          ['/d', '/s', '/c', ['npx.cmd', ...args].join(' ')],
          {
            encoding: 'utf8',
          },
        )
      : spawnSync('npx', args, { encoding: 'utf8' })
  if (res.status === 0) {
    const keys = JSON.parse(res.stdout)
    serviceRoleKey = keys.find(
      (k) => k.type === 'secret' || k.id === 'service_role',
    )?.api_key
  }
}

if (!serviceRoleKey) throw new Error('SUPABASE_SERVICE_ROLE_KEY unavailable.')

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const email = `phase7_race_${Date.now()}@example.invalid`
const userRes = await admin.auth.admin.createUser({
  email,
  password: `T3st-${crypto.randomUUID()}`,
  email_confirm: true,
})
assert.ifError(userRes.error)
const userId = userRes.data.user.id

let workspaceId
try {
  const profile = await admin
    .from('user_profiles')
    .select('initial_workspace_id')
    .eq('user_id', userId)
    .single()
  assert.ifError(profile.error)
  workspaceId = profile.data.initial_workspace_id

  const setSettings = await admin
    .from('app_settings')
    .update({
      translation_enabled: true,
      translation_pause: false,
      translation_provider: 'deepl_free',
      translation_char_limit: 50000,
      translation_request_limit: 1,
    })
    .eq('workspace_id', workspaceId)
  assert.ifError(setSettings.error)

  const c1 = await admin
    .from('comments')
    .insert({
      workspace_id: workspaceId,
      youtube_comment_id: 'race-1',
      youtube_thread_id: 'race-t-1',
      youtube_video_id: 'vid12345678',
      text_original: 'Necesito ayuda con videos.',
      published_at: new Date().toISOString(),
    })
    .select('id')
    .single()
  assert.ifError(c1.error)

  const c2 = await admin
    .from('comments')
    .insert({
      workspace_id: workspaceId,
      youtube_comment_id: 'race-2',
      youtube_thread_id: 'race-t-2',
      youtube_video_id: 'vid12345678',
      text_original: 'Quiero editar mis videos.',
      published_at: new Date().toISOString(),
    })
    .select('id')
    .single()
  assert.ifError(c2.error)

  const { stdout } = await exec(process.execPath, [
    cli,
    'db',
    'query',
    target,
    '--read-only',
    "select clock_timestamp() + interval '10 seconds' as start",
  ])
  const start = new Date(JSON.parse(stdout).rows[0].start).toISOString()

  async function contender(commentId, index) {
    const token = crypto.randomUUID()
    const sql = `
      begin;
      set local plpgsql.check_asserts = on;
      do $$
      declare
        v_job uuid;
        v_res jsonb;
      begin
        insert into private.translation_jobs(
          workspace_id, source_entity_type, source_entity_id, source_text_hash,
          source_language, target_language, provider, model, state, attempts,
          lease, lease_expires_at, idempotency_key, character_estimate
        ) values (
          '${workspaceId}', 'comment', '${commentId}', (select private.sha256_hex(text_original) from public.comments where id = '${commentId}'),
          'es', 'en', 'deepl_free', 'deepl-v2-free', 'PROCESSING', 1,
          '${token}', now() + interval '2 minutes', 'race-${index}-${token}', 25
        ) returning id into v_job;
        perform pg_sleep(greatest(0, extract(epoch from '${start}'::timestamptz - clock_timestamp())));
        perform set_config('lock_timeout', '750ms', true);
        begin
          v_res := public.phase7_worker('${token}', 'reserve', '{"provider":"${index === 1 ? 'deepl_free' : 'azure_translator_f0'}"}');
          assert v_res = 'true'::jsonb;
        exception when lock_not_available then
          raise exception 'PHASE7_COMPETING_RESERVATION_BLOCKED';
        end;
        perform pg_sleep(3);
      end $$;
      rollback;
    `
    try {
      await exec(process.execPath, [cli, 'db', 'query', target, '--yes', sql], {
        timeout: 45000,
      })
      return 'reserved'
    } catch (e) {
      const out = String(e.stdout) + String(e.stderr)
      if (/(?:message|ERROR)[^\n]{0,200}PHASE7_COMPETING_RESERVATION_BLOCKED/.test(out)) {
        return 'blocked'
      }
      throw new Error('Unexpected race outcome: ' + out.slice(-1200))
    }
  }

  const results = await Promise.all([contender(c1.data.id, 1), contender(c2.data.id, 2)])
  assert.deepEqual(results.sort(), ['blocked', 'reserved'])
  console.info(
    'Two Cloud DEV transactions contended inside phase7_worker. One acquired the reservation and the competing transaction blocked. Both rolled back cleanly.',
  )
} finally {
  await admin.from('workspace_members').delete().eq('user_id', userId)
  await admin.from('user_profiles').delete().eq('user_id', userId)
  await admin.auth.admin.deleteUser(userId)
  if (workspaceId)
    assert.ifError((await admin.from('workspaces').delete().eq('id', workspaceId)).error)
}
