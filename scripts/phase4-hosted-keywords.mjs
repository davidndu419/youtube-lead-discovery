import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { checkHostedProspects, fixtureChannel } from './phase5-hosted-prospects.mjs'

export async function checkHostedKeywords({ owner, service, password, readers }) {
  const workspace = owner.workspaceId
  assert.match(owner.user.email, /^phase1_.*@example\.invalid$/)
  const origin = process.argv.includes('--local-frontend')
    ? 'http://127.0.0.1:5173'
    : 'https://youtube-lead-discovery.vercel.app'
  const id = crypto.randomUUID()
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const campaign = await service.from('campaigns').insert({
      id,
      workspace_id: workspace,
      created_by: owner.user.id,
      name: 'Stored comment acceptance',
    })
    assert.ifError(campaign.error)
    const comments = await service
      .from('comments')
      .insert(
        ['I need help today', 'Need help? Subscribe to my channel'].map((text, i) => ({
          workspace_id: workspace,
          youtube_comment_id: 'fixture-' + i,
          youtube_thread_id: 'thread-' + i,
          youtube_video_id: 'abcDEF01234',
          text_original: text,
          published_at: new Date().toISOString(),
          author_display_name: 'Fixture author',
          author_channel_id: i === 0 ? fixtureChannel : null,
        })),
      )
      .select('id')
    assert.ifError(comments.error)
    const links = await service.from('campaign_comments').insert(
      comments.data.map((c) => ({
        workspace_id: workspace,
        campaign_id: id,
        comment_id: c.id,
      })),
    )
    assert.ifError(links.error)
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    page.setDefaultTimeout(30000)
    await page.goto(origin + '/sign-in')
    await page.getByLabel('Email address').fill(owner.user.email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL(origin + '/')
    await page.goto(origin + '/keyword-management')
    await page.getByRole('link', { name: 'Create profile' }).click()
    await page.getByLabel('Profile name').fill('Editing requests')
    await page
      .getByRole('group', { name: 'Positive keywords' })
      .getByLabel('One phrase per line')
      .fill('need help\nbusco editor')
    await page.getByRole('button', { name: 'Add positive keywords' }).click()
    await page
      .getByRole('group', { name: 'Exclusions' })
      .getByLabel('One phrase per line')
      .fill('subscribe to my channel')
    await page.getByRole('button', { name: 'Add exclusions' }).click()
    await page.getByLabel('Hard exclusion').check()
    await page.getByText('Advanced scoring rules').click()
    await page.getByLabel('Relevance threshold').fill('40')
    await page.getByRole('button', { name: 'Save draft' }).click()
    await page.getByRole('link', { name: 'Editing requests' }).click()
    await page.getByRole('button', { name: 'Activate version 1' }).click()
    await page.getByText('Version 1 · Current', { exact: true }).waitFor()
    await page.goto(origin + '/campaigns/' + id)
    await page
      .getByRole('combobox', { name: 'Keyword profile' })
      .selectOption({ label: 'Editing requests · v1' })
    await page.getByRole('button', { name: 'Assign version' }).click()
    await page.getByRole('button', { name: 'Reprocess stored comments' }).click()
    await page.getByText('2 processed · 0 errors').waitFor()
    await page.getByLabel('Show comments').selectOption('RELEVANT')
    await page.getByText('Score meets threshold.').waitFor()
    assert.equal(await page.locator('blockquote').count(), 1)
    await page.getByLabel('Show comments').selectOption('NOT_RELEVANT')
    await page.getByText('A hard exclusion matched.').waitFor()
    assert.equal(await page.locator('blockquote').count(), 1)
    await page.getByRole('button', { name: 'Reprocess stored comments' }).click()
    await page.getByText('0 processed · 0 errors').waitFor()
    if (process.argv.includes('--prospects')) {
      await page.goto(origin + '/potential-engagements?campaign=' + id)
      await page.getByRole('link', { name: 'Review candidate' }).click()
      await page.getByRole('button', { name: 'Mark reviewed' }).click()
      await page.getByText('Review saved.').waitFor()
      await page.getByRole('button', { name: 'Dismiss', exact: true }).click()
      await page.getByRole('button', { name: 'Restore to new' }).waitFor()
      await page.getByRole('link', { name: 'View person' }).click()
      await page
        .getByRole('heading', { name: 'Campaigns and discovery history' })
        .waitFor()
      await page.getByRole('link', { name: 'All people' }).click()
      await page.getByLabel('Search people').fill('Fixture author')
      await page.getByRole('link', { name: 'Fixture author', exact: true }).waitFor()
      console.info(
        'Signed-in Phase 5 directory, person history and candidate review passed.',
      )
      await checkHostedProspects({
        readers,
        owner,
        service,
        workspace,
        firstCampaign: id,
        source: comments.data[0].id,
      })
    }
    if (process.argv.includes('--ai')) {
      const { checkHostedAI } = await import('./phase6-hosted-ai.mjs')
      await checkHostedAI({ page, origin, id, owner, readers, workspace })
    }
    console.info(
      'Signed-in Phase 4 browser acceptance passed: 2 stored comments, 1 relevant, 1 excluded, 0 duplicate evaluations.',
    )
  } finally {
    await browser.close()
    // The version creator FK is restrictive. Release this specific fixture workspace before removing its auth user.
    assert.ifError(
      (
        await service
          .from('campaigns')
          .delete()
          .eq('workspace_id', workspace)
          .eq('id', id)
      ).error,
    )
    assert.ifError(
      (
        await service
          .from('user_profiles')
          .delete()
          .eq('user_id', owner.user.id)
          .eq('initial_workspace_id', workspace)
      ).error,
    )
    assert.ifError((await service.from('workspaces').delete().eq('id', workspace)).error)
  }
}
