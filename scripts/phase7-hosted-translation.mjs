import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'

export async function checkHostedTranslation({
  owner,
  member,
  outsider,
  password,
  service,
}) {
  const workspaceId = owner.workspaceId
  const origin = process.argv.includes('--local-ui')
    ? 'http://127.0.0.1:5173'
    : 'https://youtube-lead-discovery.vercel.app'

  // 1. Authorization & direct REST write denial checks
  assert.ok(
    (
      await outsider.client.rpc('phase7', {
        p_workspace: workspaceId,
        p_action: 'status',
      })
    ).error,
  )
  assert.ok(
    (
      await member.client.rpc('phase7', {
        p_workspace: workspaceId,
        p_action: 'configure',
        p_data: {
          enabled: true,
          provider: 'deepl_free',
          preferredLanguage: 'en',
          charLimit: 50000,
          requestLimit: 200,
        },
      })
    ).error,
  )
  assert.ok(
    (
      await owner.client
        .from('app_settings')
        .update({ translation_enabled: true })
        .eq('workspace_id', workspaceId)
    ).error,
  )
  assert.ok(
    (
      await owner.client.from('translation_records').insert({
        workspace_id: workspaceId,
        source_entity_type: 'comment',
        source_entity_id: crypto.randomUUID(),
        source_text_hash: 'forged',
        source_language: 'es',
        target_language: 'en',
        provider: 'deepl_free',
        model: 'deepl-v2-free',
      })
    ).error,
  )
  assert.ok(
    (
      await owner.client.from('translation_usage').insert({
        workspace_id: workspaceId,
        provider: 'deepl_free',
        model: 'deepl-v2-free',
        source_language: 'es',
        target_language: 'en',
        success: true,
      })
    ).error,
  )

  const added = []
  async function insert(table, fields) {
    const id = crypto.randomUUID()
    const res = await service
      .from(table)
      .insert({ id, workspace_id: workspaceId, ...fields })
    assert.ifError(res.error)
    added.unshift({ table, id })
    return id
  }

  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const date = new Date().toISOString()
    const person = await insert('people', {
      youtube_channel_id: 'UC' + 'M'.repeat(22),
      display_name: 'Multilingual prospect',
    })
    const campaign = await insert('campaigns', {
      name: 'Spanish Video Editing Leads',
      created_by: owner.user.id,
      expected_prospect_language: 'es',
      preferred_reply_language: 'es',
    })
    const comment = await insert('comments', {
      youtube_comment_id: 'p7-es-comment',
      youtube_thread_id: 'p7-es-thread',
      youtube_video_id: 'p7video1234',
      author_person_id: person,
      author_channel_id: 'UC' + 'M'.repeat(22),
      author_display_name: 'Multilingual prospect',
      text_original: 'Necesito ayuda con la edición de mis videos.',
      published_at: date,
    })
    const link = await insert('campaign_comments', {
      campaign_id: campaign,
      person_id: person,
      comment_id: comment,
      processing_status: 'RELEVANT',
      decision_source: 'Manual',
    })
    const engagement = await insert('potential_engagements', {
      campaign_comment_id: link,
      qualification_source: 'MANUAL',
      status: 'REVIEWED',
    })
    const health = await owner.client.functions.invoke('translation', {
      body: { health: true },
    })
    assert.ifError(health.error)
    assert.equal(health.data.data.liveDispatchLocked, true)
    for (const provider of Object.values(health.data.data.providers)) {
      assert.equal(provider.transferAllowed, false)
      assert.equal(provider.freeVerified, false)
    }
    const rpc = async (p_action, p_data = {}) => {
      const result = await owner.client.rpc('phase7', {
        p_workspace: workspaceId,
        p_action,
        p_data,
      })
      assert.ifError(result.error)
      return result.data
    }
    const configure = (enabled, preferredLanguage = 'en', requestLimit = 200) =>
      rpc('configure', {
        enabled,
        preferredLanguage,
        requestLimit,
        charLimit: 50000,
        provider: 'deepl_free',
        outgoingEnabled: true,
      })
    for (const ai_mode_default of ['AI', 'MANUAL']) {
      assert.ifError(
        (
          await service
            .from('app_settings')
            .update({ ai_mode_default })
            .eq('workspace_id', workspaceId)
        ).error,
      )
      for (const enabled of [true, false]) {
        await configure(enabled)
        assert.equal((await rpc('status')).enabled, enabled)
        const ai = await owner.client.rpc('phase6', {
          p_workspace: workspaceId,
          p_action: 'status',
        })
        assert.ifError(ai.error)
        assert.equal(ai.data.enabled, ai_mode_default === 'AI')
      }
    }
    await rpc('campaignLanguage', {
      campaign,
      expectedProspectLanguage: 'es',
      preferredReplyLanguage: 'es',
    })
    const detail = await owner.client.functions.invoke('youtube', {
      body: { action: 'campaignDetail', workspaceId, id: campaign },
    })
    assert.ifError(detail.error)
    assert.equal(detail.data.data.campaigns[0].preferred_reply_language, 'es')
    const cacheInsert = await service.from('translation_records').insert({
      workspace_id: workspaceId,
      source_entity_type: 'comment',
      source_entity_id: comment,
      source_text_hash: await sha256Hex('Necesito ayuda con la edición de mis videos.'),
      source_language: 'es',
      target_language: 'en',
      translated_text: 'I need help editing my videos.',
      provider: 'deepl_free',
      model: 'deepl-v2-free',
      status: 'COMPLETED',
    })
    assert.ifError(cacheInsert.error)

    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 850 } })
      console.info('Testing viewport', width)
      page.setDefaultTimeout(18000)
      await page.goto(origin + '/translation-settings')
      await page.getByLabel('Email address').fill(owner.user.email)
      await page.getByLabel('Password', { exact: true }).fill(password)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await page.waitForURL((u) => !u.pathname.startsWith('/sign-in'))

      // Translation Settings check
      await page.goto(origin + '/translation-settings')
      await page.getByRole('heading', { name: 'Translation Settings' }).waitFor()
      await page.getByText(/Live external dispatch safety lock active/).waitFor()
      await page
        .getByText(/Server credential: (Not configured|Configured)/)
        .first()
        .waitFor()
      if (width === 1280) {
        await page.getByLabel('Operator preferred language').selectOption('fr')
        await page.getByLabel(/Enable Translation Mode/).check()
        await page.getByRole('button', { name: 'Save translation settings' }).click()
        await page.getByText('Translation settings saved.').waitFor()
        assert.equal((await rpc('status')).preferredLanguage, 'fr')
        await configure(true)
      }

      // Potential Engagement original/translated toggle & outgoing preview check
      await page.goto(origin + '/potential-engagements/' + engagement)
      await page.getByText('Original · Spanish (es)').waitFor()
      await page.getByRole('button', { name: 'Translated' }).click()
      await page.getByText('I need help editing my videos.').waitFor()
      await page.getByRole('button', { name: 'Original' }).click()

      await page
        .getByRole('textbox', {
          name: 'This reply will be published publicly on YouTube.',
        })
        .fill('Hi! What kind of videos are you looking to edit?')
      await page.getByRole('checkbox', { name: /Translate outgoing reply/ }).check()
      await page.getByLabel('Outgoing target language').selectOption('es')
      await page.route('**/rest/v1/rpc/phase7', async (route) => {
        if (
          route.request().method() !== 'POST' ||
          route.request().postDataJSON().p_action !== 'requestTranslation'
        )
          return route.continue()
        const response = await route.fetch({
          postData: { ...route.request().postDataJSON(), p_action: 'status', p_data: {} },
        })
        await route.fulfill({ response, json: { state: 'POLICY_BLOCKED' } })
      })
      await page.getByRole('button', { name: 'Generate translation preview' }).click()
      await page.getByText(/Live translation dispatch is locked pending/).waitFor()
      await page.unroute('**/rest/v1/rpc/phase7')
      await page
        .getByLabel(/Final translated text/)
        .fill('¡Hola! ¿Qué tipo de videos necesitas editar?')
      await page.getByRole('button', { name: 'Confirm exact final reply' }).click()
      await page
        .getByText('Exact translated text confirmed for public YouTube reply.')
        .waitFor()
        .catch(async (error) => {
          console.error((await page.locator('body').innerText()).slice(-680))
          throw error
        })
      const saved = page.waitForResponse(
        (r) =>
          r.url().endsWith('/rpc/phase7') &&
          r.request().method() === 'POST' &&
          r.request().postDataJSON().p_action === 'saveTranslationDraft',
      )
      await page.getByLabel(/Final translated text/).fill('Texto editado')
      assert.ok((await saved).ok())
      const draft = await service
        .from('message_drafts')
        .select('translation_confirmed_at,approved_text')
        .eq('workspace_id', workspaceId)
        .single()
      assert.ifError(draft.error)
      assert.equal(draft.data.translation_confirmed_at, null)
      assert.equal(draft.data.approved_text, null)
      assert.ok(
        await page.getByRole('button', { name: 'Confirm exact final reply' }).isEnabled(),
      )
      // YouTube connection/write scope is absent on isolated fixture, so Publish stays disabled safely
      assert.equal(
        await page.getByRole('button', { name: 'Publish reply' }).isDisabled(),
        true,
      )
      if (width === 390) {
        await configure(true, 'fr', 1)
        // SQL tests cover real exhaustion inside a transaction. Never seed immutable usage here.
        await page.route('**/rest/v1/rpc/phase7', async (route) => {
          if (
            route.request().method() !== 'POST' ||
            route.request().postDataJSON().p_action !== 'status'
          )
            return route.continue()
          const response = await route.fetch()
          const status = await response.json()
          status.usage.requests24h = 1
          status.usage.estimatedRequestsRemaining = 0
          await route.fulfill({ response, json: status })
        })
        await page.goto(origin + '/translation-settings')
        await page
          .getByRole('status')
          .filter({ hasText: /Translation allowance is temporarily exhausted/ })
          .waitFor()
        await configure(true)
      }
      await page.close()
      assert.ifError(
        (await service.from('message_drafts').delete().eq('workspace_id', workspaceId))
          .error,
      )
    }
    console.info(
      'Hosted Phase 7 Translation Settings, incoming toggle & outgoing confirmation passed (desktop & mobile).',
    )
  } finally {
    await browser.close()
    await service.from('translation_records').delete().eq('workspace_id', workspaceId)
    await service.from('message_drafts').delete().eq('workspace_id', workspaceId)
    for (const { table, id } of added) {
      await service.from(table).delete().eq('workspace_id', workspaceId).eq('id', id)
    }
  }
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
