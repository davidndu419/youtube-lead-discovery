import assert from 'node:assert/strict'
import { chromium, expect } from '@playwright/test'
export async function checkOperations({ owner, member, outsider, password }) {
  const w = owner.workspaceId
  const call = (fixture, p_action, p_data = {}) =>
    fixture.client.rpc('phase9', { p_workspace: w, p_action, p_data })
  assert.ok((await call(outsider, 'status')).error)
  assert.ok((await call(member, 'stop')).error)
  assert.ok(
    (await call(member, 'delete', { scope: 'WORKSPACE', confirm: 'DELETE WORKSPACE' }))
      .error,
  )
  assert.equal((await call(member, 'status')).data.audit, undefined)
  for (const name of [
    'deletion_requests',
    'retention_jobs',
    'notification_preferences',
    'quota_allocations',
  ]) {
    assert.ok(
      (await owner.client.from(name).update({ workspace_id: w }).eq('workspace_id', w))
        .error,
    )
  }
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const origin = 'https://youtube-lead-discovery.vercel.app'
  try {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 850 } })
      page.setDefaultTimeout(45000)
      await page.goto(origin + '/settings')
      await page.getByLabel('Email address').fill(owner.user.email)
      await page.getByLabel('Password', { exact: true }).fill(password)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await page.waitForURL((u) => !u.pathname.startsWith('/sign-in'))
      await page.goto(origin + '/settings')
      for (const name of [
        'Operational controls',
        'Provider safety',
        'Retention and worker health',
        'Audit history',
        'Data and privacy',
      ])
        await page.getByRole('heading', { name, exact: true }).waitFor()
      await page.getByText('Retention', { exact: true }).waitFor()
      page.once('dialog', (dialog) => dialog.accept())
      await page.getByRole('button', { name: 'Emergency stop publishing' }).click()
      await page.getByText('Control updated.').waitFor()
      assert.equal((await call(owner, 'status')).data.publishingPaused, true)
      const toggle = page.getByLabel('Receive new notices')
      const response = page.waitForResponse(
        (r) =>
          r.url().endsWith('/rpc/phase9') &&
          r.request().method() === 'POST' &&
          r.request().postDataJSON().p_action === 'notifications',
      )
      await toggle.click()
      assert.ok((await response).ok())
      assert.equal((await call(owner, 'status')).data.alerts, width === 390)
      await expect(toggle).toBeEnabled({ timeout: 30000 })
      const filtered = page.waitForResponse(
        (r) =>
          r.url().endsWith('/rpc/phase9') &&
          r.request().method() === 'POST' &&
          r.request().postDataJSON().p_data?.filter === 'operations.stop',
      )
      await page.getByLabel('Filter by action').fill('operations.stop')
      assert.ok((await filtered).ok())
      await page.getByText('operations.stop', { exact: true }).first().waitFor()
      await page
        .getByRole('combobox', { name: /Deletion request/i })
        .selectOption('WORKSPACE')
      const button = page.getByRole('button', { name: 'Request deletion' })
      assert.ok(await button.isDisabled())
      await page.getByLabel('Type DELETE WORKSPACE').fill('DELETE WORKSPACE')
      await expect(button).toBeEnabled()
      await page.goto(origin + '/quota-guard')
      await page
        .getByRole('heading', { name: /Quota Guard/i })
        .first()
        .waitFor()
      await page.goto(origin + '/youtube-connection')
      await page
        .getByText(/Disconnected/i)
        .first()
        .waitFor()
      if (process.argv.includes('--release')) {
        const routes = [
          'campaigns',
          'potential-engagements',
          'people',
          'conversations',
          'notifications',
          'ai-control-centre',
          'translation-settings',
          'keyword-management',
          'settings',
        ]
        for (const path of routes) {
          if (width < 768)
            await page.getByRole('button', { name: 'Open navigation menu' }).click()
          const started = Date.now()
          const link = page.locator('nav a[href="/' + path + '"]:visible').first()
          await link.click()
          const main = page.locator('main')
          await main.locator('h1,h2').first().waitFor()
          if (path === 'ai-control-centre')
            await main.getByRole('heading', { name: /AI Control Centre/ }).waitFor()
          if (path === 'translation-settings')
            await main
              .getByText('Live external dispatch safety lock active', { exact: true })
              .waitFor()
          if (path === 'ai-control-centre')
            await main
              .getByText(/Free tier only. Provider requests are blocked/)
              .first()
              .waitFor()
          if (path === 'settings')
            await main.getByText(/Azure live dispatch is locked/).waitFor()
          if (path === 'people') {
            const search = main.getByLabel('Search people')
            let requests = 0
            page.on('request', (r) => {
              if (
                r.url().endsWith('/rpc/prospect_page') &&
                r.method() === 'POST' &&
                r.postDataJSON().p_search
              )
                requests++
            })
            await search.pressSequentially('synthetic', { delay: 20 })
            await page.waitForTimeout(900)
            assert.equal(requests, 1)
          }
          assert.equal(
            await page.evaluate(
              () =>
                globalThis.document.documentElement.scrollWidth >
                globalThis.innerWidth + 2,
            ),
            false,
            path + ' horizontal overflow',
          )
          console.log('Route passed', path, width, Date.now() - started)
        }
      }
      await page.close()
      console.log('Hosted operational controls passed', width)
    }
  } finally {
    await browser.close()
  }
}
