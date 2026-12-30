import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import process from 'node:process'

import { createClient } from '@supabase/supabase-js'

try {
  process.loadEnvFile?.('.env')
} catch {
  // CI and protected hosted-test environments provide variables directly.
}

if (!process.env.VITE_SUPABASE_URL || !process.env.VITE_SUPABASE_ANON_KEY) {
  delete process.env.VITE_SUPABASE_URL
  delete process.env.VITE_SUPABASE_ANON_KEY
  try {
    process.loadEnvFile?.('.env.example')
  } catch {
    // The required-name check below reports unavailable browser configuration.
  }
}

const supabaseUrl = process.env.VITE_SUPABASE_URL
const anonKey = process.env.VITE_SUPABASE_ANON_KEY
let serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const testPassword =
  process.env.PHASE1_TEST_USER_PASSWORD ?? `T3st-${crypto.randomUUID()}-workspace`
const expectedProjectRef = process.env.SUPABASE_DEV_PROJECT_REF

if (!supabaseUrl || !anonKey || !expectedProjectRef) {
  console.error(
    'Phase 1 Cloud DEV integration requires VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY and SUPABASE_DEV_PROJECT_REF.',
  )
  process.exit(2)
}

const actualProjectRef = new URL(supabaseUrl).hostname.split('.')[0]
if (actualProjectRef !== expectedProjectRef) {
  console.error(
    'Refusing integration tests because the browser URL and explicit DEV project ref differ.',
  )
  process.exit(2)
}

if (!serviceRoleKey) {
  const argumentsForCli = [
    'supabase',
    'projects',
    'api-keys',
    `--remote=${expectedProjectRef}`,
    '--reveal',
    '--output',
    'json',
  ]
  const result =
    process.platform === 'win32'
      ? spawnSync(
          process.env.ComSpec ?? 'cmd.exe',
          ['/d', '/s', '/c', ['npx.cmd', ...argumentsForCli].join(' ')],
          {
            encoding: 'utf8',
          },
        )
      : spawnSync('npx', argumentsForCli, { encoding: 'utf8' })

  if (result.status !== 0) {
    console.error(
      'A transient Cloud DEV server test key could not be obtained from the authenticated CLI profile.',
    )
    process.exit(2)
  }

  try {
    const keys = JSON.parse(result.stdout)
    serviceRoleKey = keys.find(
      (key) => key.type === 'secret' || key.id === 'service_role',
    )?.api_key
  } catch {
    console.error('Cloud DEV API-key metadata could not be parsed safely.')
    process.exit(2)
  }
}

if (!serviceRoleKey) {
  console.error('No server-authorized Cloud DEV test key was available.')
  process.exit(2)
}

const runId = `phase1_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`
const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})
const createdUserIds = []
const createdWorkspaceIds = []

function userClient() {
  return createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

async function removeStalePhase1Fixtures() {
  const list = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
  assert.ifError(list.error)
  const staleBefore = Date.now() - 86400000
  const staleUsers = list.data.users.filter(
    (user) =>
      /^phase1_.*@example\.invalid$/.test(user.email ?? '') &&
      Date.parse(user.created_at) < staleBefore,
  )

  for (const user of staleUsers) {
    const profiles = await admin
      .from('user_profiles')
      .select('initial_workspace_id')
      .eq('user_id', user.id)
    assert.ifError(profiles.error)
    for (const profile of profiles.data)
      createdWorkspaceIds.push(profile.initial_workspace_id)
    const memberships = await admin
      .from('workspace_members')
      .delete()
      .eq('user_id', user.id)
    assert.ifError(memberships.error)
    const profilesDelete = await admin
      .from('user_profiles')
      .delete()
      .eq('user_id', user.id)
    assert.ifError(profilesDelete.error)
    const deleted = await admin.auth.admin.deleteUser(user.id)
    assert.ifError(deleted.error)
  }

  for (const workspaceId of [...new Set(createdWorkspaceIds)].reverse()) {
    const deleted = await admin.from('workspaces').delete().eq('id', workspaceId)
    assert.ifError(deleted.error)
  }
  createdWorkspaceIds.length = 0
}

async function createFixtureUser(label) {
  const email = `${runId}_${label}@example.invalid`
  const result = await admin.auth.admin.createUser({
    email,
    password: testPassword,
    email_confirm: true,
    user_metadata: { display_name: `Phase 1 ${label}` },
  })
  assert.ifError(result.error)
  assert.ok(result.data.user)
  createdUserIds.push(result.data.user.id)

  const client = userClient()
  const signIn = await client.auth.signInWithPassword({ email, password: testPassword })
  assert.ifError(signIn.error)

  const bootstrap = await client.rpc('ensure_user_workspace')
  assert.ifError(bootstrap.error)
  assert.equal(bootstrap.data.length, 1)
  assert.equal(bootstrap.data[0].role, 'owner')
  createdWorkspaceIds.push(bootstrap.data[0].workspace_id)

  return { client, user: result.data.user, workspaceId: bootstrap.data[0].workspace_id }
}

async function cleanup() {
  for (const userId of createdUserIds.reverse()) {
    await admin.from('workspace_members').delete().eq('user_id', userId)
    await admin.from('user_profiles').delete().eq('user_id', userId)
    const result = await admin.auth.admin.deleteUser(userId)
    if (result.error)
      console.warn(`Cleanup warning for fixture user ${userId.slice(0, 8)}.`)
  }

  for (const workspaceId of [...new Set(createdWorkspaceIds)].reverse()) {
    const result = await admin.from('workspaces').delete().eq('id', workspaceId)
    if (result.error)
      console.warn(`Cleanup warning for fixture workspace ${workspaceId.slice(0, 8)}.`)
  }
}

try {
  await removeStalePhase1Fixtures()

  const [ownerA, ownerB, adminFixture, memberFixture] = await Promise.all([
    createFixtureUser('owner_a'),
    createFixtureUser('owner_b'),
    createFixtureUser('admin'),
    createFixtureUser('member'),
  ])

  const retry = await ownerA.client.rpc('ensure_user_workspace')
  assert.ifError(retry.error)
  assert.deepEqual(retry.data, [{ workspace_id: ownerA.workspaceId, role: 'owner' }])

  const bootstrapFacts = await admin
    .from('workspace_members')
    .select('id, workspace_id, user_id, role')
    .eq('user_id', ownerA.user.id)
  assert.ifError(bootstrapFacts.error)
  assert.equal(bootstrapFacts.data.length, 1)

  const settingsFacts = await admin
    .from('app_settings')
    .select('workspace_id')
    .eq('workspace_id', ownerA.workspaceId)
  assert.ifError(settingsFacts.error)
  assert.equal(settingsFacts.data.length, 1)

  const addRoles = await admin.from('workspace_members').insert([
    { workspace_id: ownerA.workspaceId, user_id: adminFixture.user.id, role: 'admin' },
    { workspace_id: ownerA.workspaceId, user_id: memberFixture.user.id, role: 'member' },
  ])
  assert.ifError(addRoles.error)

  const crossWorkspaceRead = await ownerA.client
    .from('workspaces')
    .select('id')
    .eq('id', ownerB.workspaceId)
  assert.ifError(crossWorkspaceRead.error)
  assert.equal(crossWorkspaceRead.data.length, 0)

  const crossSettingsRead = await ownerA.client
    .from('app_settings')
    .select('workspace_id')
    .eq('workspace_id', ownerB.workspaceId)
  assert.ifError(crossSettingsRead.error)
  assert.equal(crossSettingsRead.data.length, 0)

  const crossUpdate = await ownerA.client
    .from('app_settings')
    .update({ manual_score_threshold: 99 })
    .eq('workspace_id', ownerB.workspaceId)
    .select('workspace_id')
  assert.ifError(crossUpdate.error)
  assert.equal(crossUpdate.data.length, 0)

  const forbiddenInsert = await ownerA.client
    .from('workspace_members')
    .insert({ workspace_id: ownerB.workspaceId, user_id: ownerA.user.id, role: 'owner' })
  assert.ok(forbiddenInsert.error)

  const forbiddenDelete = await ownerA.client
    .from('workspace_members')
    .delete()
    .eq('workspace_id', ownerB.workspaceId)
    .eq('user_id', ownerB.user.id)
  assert.ok(forbiddenDelete.error)

  const forbiddenRpc = await ownerA.client.rpc('set_workspace_member_role', {
    p_workspace_id: ownerB.workspaceId,
    p_member_user_id: ownerB.user.id,
    p_role: 'member',
  })
  assert.ok(forbiddenRpc.error)

  const ownerCapability = await ownerA.client.rpc('has_workspace_capability', {
    p_workspace_id: ownerA.workspaceId,
    p_capability: 'settings.manage',
  })
  assert.ifError(ownerCapability.error)
  assert.equal(ownerCapability.data, true)

  const adminCapability = await adminFixture.client.rpc('has_workspace_capability', {
    p_workspace_id: ownerA.workspaceId,
    p_capability: 'audit.read',
  })
  assert.ifError(adminCapability.error)
  assert.equal(adminCapability.data, true)

  const memberCapability = await memberFixture.client.rpc('has_workspace_capability', {
    p_workspace_id: ownerA.workspaceId,
    p_capability: 'settings.manage',
  })
  assert.ifError(memberCapability.error)
  assert.equal(memberCapability.data, false)

  const ownerSettingsUpdate = await ownerA.client
    .from('app_settings')
    .update({ manual_score_threshold: 61 })
    .eq('workspace_id', ownerA.workspaceId)
    .select('manual_score_threshold')
  assert.ifError(ownerSettingsUpdate.error)
  assert.equal(ownerSettingsUpdate.data[0]?.manual_score_threshold, 61)

  const memberSettingsUpdate = await memberFixture.client
    .from('app_settings')
    .update({ manual_score_threshold: 99 })
    .eq('workspace_id', ownerA.workspaceId)
    .select('manual_score_threshold')
  assert.ifError(memberSettingsUpdate.error)
  assert.equal(memberSettingsUpdate.data.length, 0)

  const settingsAudit = await ownerA.client
    .from('audit_logs')
    .select('id')
    .eq('workspace_id', ownerA.workspaceId)
    .eq('action', 'workspace.settings_changed')
  assert.ifError(settingsAudit.error)
  assert.equal(settingsAudit.data.length, 1)

  const anonymous = userClient()
  const anonymousRead = await anonymous.from('workspaces').select('id')
  assert.ok(anonymousRead.error)

  const auditRows = await ownerA.client
    .from('audit_logs')
    .select('id')
    .eq('workspace_id', ownerA.workspaceId)
    .limit(1)
  assert.ifError(auditRows.error)
  assert.ok(auditRows.data[0])

  const auditUpdate = await ownerA.client
    .from('audit_logs')
    .update({ action: 'tampered' })
    .eq('id', auditRows.data[0].id)
  assert.ok(auditUpdate.error)

  const auditDelete = await ownerA.client
    .from('audit_logs')
    .delete()
    .eq('id', auditRows.data[0].id)
  assert.ok(auditDelete.error)

  const serviceOnlyRead = await ownerA.client.from('quota_projects').select('id')
  assert.ok(serviceOnlyRead.error)

  const roleEscalation = await memberFixture.client.rpc('set_workspace_member_role', {
    p_workspace_id: ownerA.workspaceId,
    p_member_user_id: memberFixture.user.id,
    p_role: 'owner',
  })
  assert.ok(roleEscalation.error)

  const lastOwnerRemoval = await ownerA.client.rpc('set_workspace_member_role', {
    p_workspace_id: ownerA.workspaceId,
    p_member_user_id: ownerA.user.id,
    p_role: 'member',
  })
  assert.ok(lastOwnerRemoval.error)

  if (process.argv.includes('--operations')) {
    const { checkOperations } = await import('./phase9-hosted.mjs')
    await checkOperations({
      owner: ownerA,
      member: memberFixture,
      outsider: ownerB,
      password: testPassword,
    })
  }
  if (process.argv.includes('--quota-guard')) {
    const { checkHostedGuard } = await import('./phase2b-hosted-guard.mjs')
    await checkHostedGuard({
      owner: ownerA,
      other: ownerB,
      admin: adminFixture,
      member: memberFixture,
      password: testPassword,
    })
  }

  if (process.argv.includes('--campaigns')) {
    const { checkHostedCampaigns } = await import('./phase3-hosted-campaigns.mjs')
    await checkHostedCampaigns({
      owner: ownerA,
      other: ownerB,
      manager: adminFixture,
      member: memberFixture,
      anonymous,
      service: admin,
      password: testPassword,
    })
  }
  if (process.argv.includes('--keywords')) {
    const { checkHostedKeywords } = await import('./phase4-hosted-keywords.mjs')
    await checkHostedKeywords({
      owner: ownerA,
      service: admin,
      password: testPassword,
      readers: { member: memberFixture.client, outsider: ownerB.client, anonymous },
    })
  }
  if (process.argv.includes('--redesign')) {
    const { checkHostedInbox } = await import('./phase11-hosted.mjs')
    await checkHostedInbox({
      owner: ownerA,
      member: memberFixture,
      outsider: ownerB,
      service: admin,
      password: testPassword,
    })
  }
  if (process.argv.includes('--inbox')) {
    const { checkHostedInbox } = await import('./phase8-hosted-inbox.mjs')
    await checkHostedInbox({
      owner: ownerA,
      member: memberFixture,
      outsider: ownerB,
      service: admin,
      password: testPassword,
    })
  }
  if (process.argv.includes('--translation')) {
    const { checkHostedTranslation } = await import('./phase7-hosted-translation.mjs')
    await checkHostedTranslation({
      owner: ownerA,
      member: memberFixture,
      outsider: ownerB,
      service: admin,
      password: testPassword,
    })
  }
  console.info(`Phase 1 Cloud DEV integration passed with isolated fixture ${runId}.`)
} finally {
  await cleanup()
}
