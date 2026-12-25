import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'

export async function checkHostedInbox({ owner, member, outsider, password, service }) {
  const translation = process.argv.includes('--translation')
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
    if (translation)
      assert.ifError(
        (
          await owner.client.rpc('phase7', {
            p_workspace: workspaceId,
            p_action: 'configure',
            p_data: {
              enabled: true,
              preferredLanguage: 'en',
              provider: 'deepl_free',
              charLimit: 50000,
              requestLimit: 200,
            },
          })
        ).error,
      )
    // Synthetic, already-published history for display acceptance only.
    // This workspace has no Google credential and no dispatchable work.
    const date = new Date().toISOString()
    const person = await insert('people', {
      youtube_channel_id: 'UC' + 'P'.repeat(22),
      display_name: 'Controlled prospect',
    })
    const campaign = await insert('campaigns', {
      name: 'Inbox fixture',
      created_by: owner.user.id,
    })
    const comment = await insert('comments', {
      youtube_comment_id: 'fixture-parent',
      youtube_thread_id: 'fixture-thread',
      youtube_video_id: 'fixture-video',
      author_person_id: person,
      text_original: 'Fixture source',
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
      ['CONTACT', 'Prospect response'],
    ]) {
      const message = await insert('conversation_messages', {
        conversation_id: conversation,
        youtube_comment_id: 'fixture-' + sender,
        parent_youtube_comment_id: 'fixture-parent',
        sender_type: sender,
        original_text: body,
        ...(translation && sender === 'CONTACT'
          ? {
              language_code: 'es',
              original_text: 'Gracias por responder',
              translation_text: 'Thanks for replying',
              translation_language: 'en',
              translation_provider: 'deepl_free',
            }
          : {}),
        published_at: date,
        publication_status: 'PUBLISHED',
      })
      if (translation && sender === 'CONTACT')
        await insert('translation_records', {
          source_entity_type: 'conversation_message',
          source_entity_id: message,
          source_text_hash: createHash('sha256')
            .update('Gracias por responder')
            .digest('hex'),
          source_language: 'es',
          target_language: 'en',
          translated_text: 'Thanks for replying',
          provider: 'deepl_free',
          model: 'deepl-v2-free',
          status: 'COMPLETED',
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
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 850 } })
      await page.goto('https://youtube-lead-discovery.vercel.app/conversations')
      await page.getByLabel('Email address').fill(owner.user.email)
      await page.getByLabel('Password', { exact: true }).fill(password)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await page.waitForURL((url) => !url.pathname.startsWith('/sign-in'))
      await page.goto('https://youtube-lead-discovery.vercel.app/conversations')
      await page.getByRole('link', { name: 'Controlled prospect' }).waitFor()
      await page.goto('https://youtube-lead-discovery.vercel.app/notifications')
      if (width === 1280) {
        await page.getByRole('button', { name: 'Mark as read' }).click()
        await page.getByText('Read', { exact: true }).waitFor()
      }
      await page.getByRole('link', { name: 'New public YouTube reply' }).click()
      await page.getByText('Public YouTube conversation · active').waitFor()
      await page.getByText('You · Manual').waitFor()
      await page.getByText('First manual reply').waitFor()
      if (translation) {
        await page.getByText('Gracias por responder', { exact: true }).waitFor()
        await page.getByRole('button', { name: 'Translated', exact: true }).click()
        await page.getByText('Thanks for replying', { exact: true }).waitFor()
        await page.getByLabel(/Show available translations/).uncheck()
        await page.getByText('Gracias por responder', { exact: true }).waitFor()
      } else await page.getByText('Prospect response', { exact: true }).waitFor()
      await page
        .getByRole('textbox', {
          name: 'This reply will be published publicly on YouTube.',
        })
        .fill('Unpublished display fixture')
      assert.equal(
        await page.getByRole('button', { name: 'Publish reply' }).isDisabled(),
        true,
      )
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
