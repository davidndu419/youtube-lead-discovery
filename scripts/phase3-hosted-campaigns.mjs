import assert from 'node:assert/strict'
import process from 'node:process'
import { chromium } from '@playwright/test'

export async function checkHostedCampaigns({
  owner,
  other,
  manager,
  member,
  anonymous,
  service,
  password,
}) {
  const workspaceId = owner.workspaceId
  const origin = process.argv.includes('--local-frontend')
    ? 'http://127.0.0.1:5173'
    : 'https://youtube-lead-discovery.vercel.app'
  assert.match(owner.user.email, /^phase1_.*@example\.invalid$/)
  const call = (client, action, fields = {}) =>
    client.functions.invoke('youtube', { body: { action, workspaceId, ...fields } })
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    // Only public metadata reads use the deployed API key. No OAuth token is used by this fixture.
    const connection = await service.from('youtube_connections').insert({
      workspace_id: workspaceId,
      connected_by_user_id: owner.user.id,
      youtube_channel_id: 'phase3-draft-fixture',
      connection_status: 'CONNECTED',
      encrypted_refresh_token: 'fixture',
      encryption_key_version: 'fixture',
    })
    assert.ifError(connection.error)
    for (const control of ['all', 'scanning'])
      assert.ifError(
        (await call(owner.client, 'control', { control, paused: false })).error,
      )
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    page.setDefaultTimeout(25000)
    await page.goto(origin + '/sign-in')
    await page.getByLabel('Email address').fill(owner.user.email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL(origin + '/')
    await page.goto(origin + '/campaigns')
    await page.getByRole('link', { name: 'New campaign' }).click()
    await page.getByLabel('Campaign name').fill('Hosted draft acceptance')
    await page.getByLabel('Scan mode').selectOption('ONE_TIME')
    await page.getByRole('button', { name: 'Create draft' }).click()
    await page.getByRole('heading', { name: 'Overview' }).waitFor()
    const id = new URL(page.url()).pathname.split('/').pop()
    const edit = {
      id,
      operation: 'edit',
      input: { name: 'Edited draft', interval: null },
    }
    assert.equal(
      (await call(other.client, 'campaignDetail', { id })).error?.context.status,
      403,
    )
    assert.equal(
      (await call(member.client, 'campaignAction', edit)).error?.context.status,
      403,
    )
    assert.ok((await call(anonymous, 'campaignList')).error)
    assert.ifError((await call(manager.client, 'campaignAction', edit)).error)
    const url = page.getByLabel('YouTube video URL')
    const add = page.getByRole('button', { name: 'Add video' })
    await url.fill('https://www.youtube.com/playlist?list=abc')
    await add.click()
    await page
      .getByRole('alert')
      .filter({ hasText: 'Enter a YouTube video URL' })
      .waitFor()
    for (const video of ['M7lc1UVf-VE', 'jNQXAC9IVRw']) {
      await url.fill('https://youtu.be/' + video)
      await add.click()
      await page.locator('article').filter({ hasText: video }).waitFor()
    }
    await url.fill('https://www.youtube.com/watch?v=M7lc1UVf-VE')
    await add.click()
    await page.getByRole('alert').filter({ hasText: 'already belongs' }).waitFor()
    const result = await call(member.client, 'campaignDetail', { id })
    assert.ifError(result.error)
    assert.equal(result.data.data.videos.length, 2)
    assert.equal(result.data.data.jobs.length, 0)
    assert(
      result.data.data.videos.every(
        (v) => v.video_title && v.video_channel_title && v.thumbnail_url,
      ),
    )
    page.once('dialog', (dialog) => dialog.accept())
    await page.getByRole('button', { name: 'Deactivate video' }).first().click()
    await page.locator('article').filter({ hasText: 'Deactivated' }).waitFor()
    const usage = await service
      .from('api_quota_usage')
      .select('charged_estimate')
      .eq('workspace_id', workspaceId)
      .eq('purpose', 'VIDEO_VALIDATION')
    assert.ifError(usage.error)
    assert.equal(
      usage.data.reduce((sum, row) => sum + row.charged_estimate, 0),
      2,
    )
    console.info(
      'Hosted mobile draft creation, two public video validations (2 units), duplicate rejection, deactivation, manager edit and workspace role checks passed.',
    )
  } finally {
    await browser.close()
    // This isolated test creates drafts only, so there are no immutable scan events to remove.
    assert.ifError(
      (
        await service
          .from('campaigns')
          .delete()
          .eq('workspace_id', workspaceId)
          .eq('status', 'DRAFT')
      ).error,
    )
    assert.ifError(
      (
        await service
          .from('youtube_connections')
          .delete()
          .eq('workspace_id', workspaceId)
          .eq('youtube_channel_id', 'phase3-draft-fixture')
      ).error,
    )
  }
}
