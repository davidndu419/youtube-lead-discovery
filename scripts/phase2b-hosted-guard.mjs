import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'

export async function checkHostedGuard({ owner, other, admin, member, password }) {
  const workspaceId = owner.workspaceId
  const action = (fixture, name, fields = {}) =>
    fixture.client.functions.invoke('youtube', {
      body: { action: name, workspaceId, ...fields },
    })
  const outsider = await action(other, 'guard')
  assert.equal(outsider.error?.context.status, 403)
  const denied = await action(member, 'control', { control: 'all', paused: true })
  assert.equal(denied.error?.context.status, 403)
  assert.equal(
    (await action(member, 'scan', { url: 'https://youtu.be/M7lc1UVf-VE' })).error?.context
      .status,
    403,
  )
  const guard = await action(member, 'guard')
  assert.ifError(guard.error)
  assert.equal(guard.data.data.project, 'youtube-lead-discovery-dev')
  assert.equal(guard.data.data.jobs.length, 0)
  const changed = await action(admin, 'control', { control: 'monitoring', paused: false })
  assert.ifError(changed.error)
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage()
    await page.goto('https://youtube-lead-discovery.vercel.app/quota-guard')
    await page.getByLabel('Email address').fill(owner.user.email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('link', { name: 'Quota Guard', exact: true }).first().click()
    await page.getByRole('heading', { name: 'App measured / estimated' }).waitFor()
    await page.getByText('youtube-lead-discovery-dev', { exact: true }).waitFor()
    await page.getByRole('columnheader', { name: 'Estimated remaining' }).waitFor()
    await page.getByRole('row', { name: /General 10000/ }).waitFor()
    await page.getByRole('row', { name: /Search 100/ }).waitFor()
    await page.getByRole('row', { name: /Video upload 100/ }).waitFor()
    await page.getByText(/Pacific reset/).waitFor()
    await page.getByText(/Latest reconciliation/).waitFor()
    await page.getByRole('heading', { name: 'Recent scan jobs' }).waitFor()
    await page.getByRole('heading', { name: 'Recent reservations' }).waitFor()
    await page.getByRole('heading', { name: 'Recent YouTube API usage' }).waitFor()
    await page.getByRole('heading', { name: 'Blocked and deferred requests' }).waitFor()
    for (const label of [
      'all YouTube activity',
      'scanning',
      'conversation polling',
      'publishing',
    ]) {
      const btn = page.getByRole('button', {
        name: new RegExp('^(Resume|Pause) ' + label + '$'),
      })
      const original = await btn.innerText()
      await btn.click()
      await page
        .getByRole('button', {
          name: (original.startsWith('Resume') ? 'Pause ' : 'Resume ') + label,
          exact: true,
        })
        .waitFor()
    }
    const final = await action(owner, 'guard')
    assert.deepEqual(final.data.data.controls, {
      all: true,
      scanning: false,
      monitoring: true,
      publishing: false,
    })
    const evidence = await owner.client
      .from('audit_logs')
      .select('id')
      .eq('workspace_id', workspaceId)
      .eq('action', 'youtube.workload_controls_changed')
    assert.ifError(evidence.error)
    assert.equal(evidence.data.length, 5)
    console.info(
      'Hosted Quota Guard rendered on Vercel. All four controls and five audit records verified. Member mutation and cross-workspace access denied.',
    )
  } finally {
    await browser.close()
  }
}
