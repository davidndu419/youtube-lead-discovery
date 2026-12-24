import assert from 'node:assert/strict'
export async function checkHostedAI({ page, origin, id, owner, readers, workspace }) {
  const args = { p_workspace: workspace }
  for (const client of [readers.anonymous, readers.outsider])
    assert.ok((await client.rpc('phase6', args)).error)
  assert.ok(
    (await readers.member.rpc('phase6', { ...args, p_action: 'configure' })).error,
  )
  assert.ok(
    (
      await owner.client.rpc('phase6_worker', {
        ticket: crypto.randomUUID(),
        op: 'claim',
      })
    ).error,
  )
  assert.ok(
    (await owner.client.from('ai_usage').insert({ workspace_id: workspace })).error,
  )
  assert.ok(
    (
      await owner.client
        .from('app_settings')
        .update({ ai_mode_default: 'AI' })
        .eq('workspace_id', workspace)
    ).error,
  )
  await page.goto(origin + '/ai-control-centre')
  await page.getByText(/Automatic publishing locked/).waitFor()
  await page
    .getByText(/Connectivity unverified/)
    .first()
    .waitFor()
  await page.getByLabel('Enable AI Mode').check()
  await page.getByLabel('Use Manual Mode').check()
  await page.locator('select[name=mode]').selectOption('APPROVAL_REQUIRED')
  await page.getByRole('button', { name: 'Save AI settings' }).click()
  await page.getByText(/Using Manual Mode when evaluation fails/).waitFor()
  await page.reload()
  await page.getByText(/Using Manual Mode when evaluation fails/).waitFor()
  await page.goto(origin + '/campaigns/' + id)
  await page.getByText('AI campaign guidance', { exact: true }).click()
  await page.getByLabel('Campaign objective').fill('Find people requesting editing')
  await page.getByRole('button', { name: 'Save guidance' }).click()
  await page.getByText('saved', { exact: true }).waitFor()
  await page
    .getByRole('button', { name: 'Reassess with current guidance', exact: true })
    .first()
    .click()
  const until = Date.now() + 135000
  let status
  do {
    await page.waitForTimeout(4000)
    const response = await owner.client.rpc('phase6', {
      ...args,
      p_data: { campaign: id },
    })
    assert.ifError(response.error)
    status = response.data
    if (status.counts.fallback) break
  } while (Date.now() < until)
  assert.equal(status.counts.fallback, 1)
  assert.equal(status.recent.length, 1)
  assert.equal(status.recent[0].error, 'POLICY_BLOCKED')
  assert.equal(status.usage, null)
  // Exercise the deployed review component without a real provider or publication.
  // Intercept every approval locally. The real RPC is covered in rollback SQL.
  const job = crypto.randomUUID()
  const final = 'What project format would help?'
  let approvals = 0
  await page.route('**/rest/v1/rpc/phase6', async (route) => {
    const request = route.request().postDataJSON()
    if (request.p_action === 'status' && request.p_data.candidate) {
      return route.fulfill({
        json: {
          ...status,
          source: 'AI',
          explanation: 'Fixture requests help.',
          recent: [
            {
              ...status.recent[0],
              id: job,
              prompt: 'reply_v1',
              state: 'COMPLETED',
              review: 'PENDING',
              error: null,
              original: 'How can I help?',
              provider: 'Gemini',
              model: 'gemini-3.1-flash-lite',
            },
          ],
        },
      })
    }
    if (request.p_action === 'status') return route.continue()
    assert.equal(request.p_action, 'approve')
    assert.equal(request.p_data.job, job)
    assert.equal(request.p_data.text, final)
    approvals++
    return route.fulfill({ json: { state: 'SIMULATED' } })
  })
  await page.goto(origin + '/potential-engagements?campaign=' + id)
  await page.getByRole('link', { name: 'Review candidate' }).first().click()
  await page.getByText(/Fixture requests help/).waitFor()
  await page.locator('textarea[name=reply]').fill(final)
  await page.getByRole('button', { name: 'Approve and publish' }).click()
  await page.getByText('simulated', { exact: true }).waitFor()
  assert.equal(approvals, 1)
  console.info(
    'Hosted draft component passed with simulated decision and intercepted approval.',
  )
  console.info(
    'Hosted AI configuration, guidance, isolation, worker and manual fallback passed.',
  )
}
