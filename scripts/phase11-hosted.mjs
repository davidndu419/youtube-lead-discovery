import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'

export async function checkHostedInbox({ owner, member, outsider, password, service }) {
  const diagnostics = process.argv.includes('--diagnostics-only')
  const workspaceId = owner.workspaceId
  const action = (client, body) =>
    client.functions.invoke('youtube', { body: { workspaceId, ...body } })
  assert.equal(
    (await action(outsider.client, { action: 'inbox', kind: 'notifications' })).error
      ?.context.status,
    403,
  )
  assert.equal(
    (await action(member.client, { action: 'manualReply' })).error?.context.status,
    403,
  )
  const empty = await action(owner.client, { action: 'inbox', kind: 'conversations' })
  if (empty.error) {
    const failure = await empty.error.context?.json()
    throw new Error(
      'Hosted inbox read failed: ' +
        String(failure?.error?.code ?? empty.error.name) +
        ' ' +
        String(failure?.error?.correlationId ?? ''),
    )
  }
  assert.deepEqual(empty.data.data, [])
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  assert.match(owner.user.email, /^phase1_.*@example\.invalid$/)
  const added = []
  async function insert(table, fields) {
    const id = crypto.randomUUID()
    const result = await service
      .from(table)
      .insert({ id, workspace_id: workspaceId, ...fields })
    assert.ifError(result.error)
    added.unshift({ table, id })
    return id
  }
  try {
    // Synthetic, already-published history for display acceptance only.
    // This workspace has no Google credential and no dispatchable work.
    const date = new Date().toISOString()
    const person = await insert('people', {
      youtube_channel_id: 'UC' + 'P'.repeat(22),
      display_name: 'Mira (example)',
    })
    const campaign = await insert('campaigns', {
      name: 'Editing tutorials',
      created_by: owner.user.id,
    })
    const comment = await insert('comments', {
      youtube_comment_id: 'fixture-parent',
      youtube_thread_id: 'fixture-thread',
      youtube_video_id: 'fixture-video',
      author_person_id: person,
      text_original: 'How do I edit a video on my phone?',
      published_at: date,
    })
    const link = await insert('campaign_comments', {
      campaign_id: campaign,
      person_id: person,
      comment_id: comment,
    })
    const job = await insert('reply_jobs', {
      campaign_id: campaign,
      person_id: person,
      original_comment_id: comment,
      parent_youtube_comment_id: 'fixture-parent',
      generated_by: 'OPERATOR',
      source_text: 'First manual reply',
      publishing_status: 'PUBLISHED',
      idempotency_key: crypto.randomUUID(),
      youtube_published_comment_id: 'fixture-first',
      published_at: date,
    })
    const thread = await insert('monitored_threads', {
      campaign_id: campaign,
      person_id: person,
      original_comment_id: comment,
      top_level_youtube_thread_id: 'fixture-parent',
      operator_reply_job_id: job,
      youtube_video_id: 'fixture-video',
      operator_reply_published_at: date,
      status: 'CONVERSATION_ACTIVE',
    })
    const conversation = await insert('conversations', {
      campaign_id: campaign,
      person_id: person,
      campaign_comment_id: link,
      monitored_thread_id: thread,
      youtube_thread_id: 'fixture-parent',
      activated_at: date,
      last_message_at: date,
      unread_count: 1,
    })
    for (const [sender, body] of [
      ['OPERATOR', 'First manual reply'],
      ['CONTACT', 'Gracias por responder · شكراً · ありがとうございます'],
    ]) {
      await insert('conversation_messages', {
        conversation_id: conversation,
        youtube_comment_id: 'fixture-' + sender,
        parent_youtube_comment_id: 'fixture-parent',
        sender_type: sender,
        original_text: body,
        published_at:
          sender === 'CONTACT' ? date : new Date(Date.parse(date) - 60000).toISOString(),
        publication_status: 'PUBLISHED',
      })
    }
    await insert('notifications', {
      user_id: owner.user.id,
      event_key: crypto.randomUUID(),
      event_type: 'PROSPECT_RESPONSE',
      person_id: person,
      campaign_id: campaign,
      conversation_id: conversation,
      title: 'New public YouTube reply',
      body: 'Fixture response',
    })
    const origin = 'https://youtube-lead-discovery.vercel.app'
    for (const width of process.argv.includes('--phone-only') ? [390] : [1366, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 880 } })
      page.setDefaultTimeout(35000)
      async function visit(path) {
        try {
          await page.goto(origin + path, { waitUntil: 'domcontentloaded' })
        } catch (error) {
          if (!/ERR_TIMED_OUT|ERR_CONNECTION_RESET|Timeout/.test(String(error)))
            throw error
          await page.goto(origin + path, { waitUntil: 'domcontentloaded' })
        }
      }
      const snap = async (name) => {
        await page.waitForTimeout(1000)
        const stats = await page.evaluate(() => [
          globalThis.document.documentElement.scrollWidth,
          globalThis.document.body.innerText.slice(0, 30),
        ])
        console.log(width, name, stats[0])
        for (const w of width === 390 ? [320, 390] : [768, 1024, 1280, 1440, 1366]) {
          await page.setViewportSize({ width: w, height: 880 })
          const actual = await page.evaluate(
            () => globalThis.document.documentElement.scrollWidth,
          )
          assert.ok(actual <= w + 1, name + ' ' + w + ' overflows to ' + actual)
        }
        await page.screenshot({
          path: 'docs/phase11/after/' + width + '-' + name + '.jpg',
          quality: 75,
          mask: [page.getByText(/@example\.invalid/).filter({ visible: true })],
        })
      }
      await visit('/sign-in')
      await page.getByLabel('Email address').waitFor()
      await snap('auth')
      await page.getByLabel('Email address').fill(owner.user.email)
      await page.getByLabel('Password', { exact: true }).fill(password)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await page.waitForURL((u) => u.pathname === '/')
      for (const route of diagnostics
        ? ['campaigns', 'ai-control-centre', 'translation-settings', 'quota-guard']
        : [
            '',
            'campaigns',
            'campaigns/new',
            'campaigns/' + campaign,
            'keyword-management',
            'lead-discovery',
            'potential-engagements',
            'people',
            'conversations',
            'conversations/' + conversation,
            'notifications',
            'ai-control-centre',
            'translation-settings',
            'youtube-connection',
            'quota-guard',
            'settings',
            'help',
          ]) {
        await visit('/' + route)
        if (route === 'campaigns')
          await page.getByRole('link', { name: 'Editing tutorials' }).first().waitFor()
        if (route === 'quota-guard') {
          const summary = page.getByText('Advanced usage and reservation history')
          await summary.waitFor()
          await summary.press('Enter')
          await page.getByRole('heading', { name: 'Recent reservations' }).waitFor()
          await summary.press('Enter')
        }
        if (route === 'translation-settings')
          await page.getByText('Recent translation jobs and provider errors').waitFor()
        await page.locator('main').first().waitFor()
        await page.locator('main h1,main h2').first().waitFor()
        if (route.endsWith(conversation)) {
          await page
            .getByText(/Gracias por responder/)
            .first()
            .waitFor()
          await page
            .getByRole('textbox', { name: /This reply will be published/ })
            .fill('Draft only')
          assert.ok(
            await page.getByRole('button', { name: 'Publish reply' }).isDisabled(),
          )
        }
        await snap(
          route.endsWith(campaign)
            ? 'detail'
            : route.endsWith(conversation)
              ? 'thread'
              : route.replace('/', '-') || 'overview',
        )
      }
      if (diagnostics) {
        await page.close()
        continue
      }
      await visit('/campaigns/new')
      await page.getByLabel(/Campaign name/).fill('Example ' + width)
      await page.getByRole('button', { name: 'Create draft' }).click()
      await page.waitForURL(/setup=videos/)
      added.unshift({
        table: 'campaigns',
        id: new URL(page.url()).pathname.split('/').at(-1),
      })
      await page.reload()
      for (const [stage, heading] of [
        ['rules', 'Add YouTube videos'],
        ['mode', 'Choose discovery rules'],
        ['review', 'Review operating mode'],
      ]) {
        await page.getByRole('heading', { name: heading, exact: true }).waitFor()
        await page
          .getByRole('button', { name: 'Next', exact: true })
          .first()
          .press('Enter')
        await page.waitForURL(new RegExp('setup=' + stage))
      }
      await page.getByRole('button', { name: 'Finish setup' }).click()
      await page.getByRole('button', { name: 'Continue setup' }).waitFor()
      await visit('/help')
      for (const label of [
        'Next example',
        'Next example',
        'Next example',
        'Next example',
        'Next example',
        'Simulate publication',
        'Next example',
      ]) {
        await page.getByRole('button', { name: label }).press('Enter')
      }
      await page.getByText(/Uso un tel/).waitFor()
      await page.close()
    }
  } finally {
    await browser.close()
    for (const { table, id } of added) {
      const removed = await service
        .from(table)
        .delete()
        .eq('workspace_id', workspaceId)
        .eq('id', id)
      assert.ifError(removed.error)
    }
  }
}
