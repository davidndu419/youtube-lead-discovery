import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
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
      await page.getByLabel('Filter by action').fill('operations.stop')
      await page.getByText('operations.stop', { exact: true }).first().waitFor()
      await page
        .getByRole('combobox', { name: /Deletion request/i })
        .selectOption('WORKSPACE')
      const button = page.getByRole('button', { name: 'Request deletion' })
      assert.ok(await button.isDisabled())
      await page.getByLabel('Type DELETE WORKSPACE').fill('DELETE WORKSPACE')
      assert.ok(await button.isEnabled())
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
      await page.close()
      console.log('Hosted operational controls passed', width)
    }
  } finally {
    await browser.close()
  }
}
