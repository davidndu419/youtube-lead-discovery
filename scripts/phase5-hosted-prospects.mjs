import assert from 'node:assert/strict'

export const fixtureChannel = 'UC_x5XG1OV2P6uZZ5FSM9Ttw'

export async function checkHostedProspects({
  readers,
  owner,
  service,
  workspace,
  firstCampaign,
  source,
}) {
  assert.match(owner.user.email, /^phase1_.*@example\.invalid$/)
  assert.equal(workspace, owner.workspaceId)
  async function checked(request) {
    const { data, error } = await request
    assert.ifError(error)
    return data
  }
  const profile = await checked(
    service
      .from('campaigns')
      .select('keyword_profile_id')
      .eq('workspace_id', workspace)
      .eq('id', firstCampaign)
      .single(),
  )
  const campaigns = await checked(
    service
      .from('campaigns')
      .insert(
        ['Second', 'Third'].map((name) => ({
          workspace_id: workspace,
          created_by: owner.user.id,
          name,
        })),
      )
      .select('id'),
  )
  const rpc = (name, args) => checked(owner.client.rpc(name, args))
  const list = (filter) =>
    rpc('prospect_page', {
      p_workspace: workspace,
      p_kind: 'candidates',
      p_filter: filter,
    })
  try {
    const unresolved = await checked(
      service
        .from('comments')
        .insert({
          workspace_id: workspace,
          youtube_comment_id: 'unknown-author',
          youtube_thread_id: 'unknown-author',
          youtube_video_id: 'abcDEF01234',
          text_original: 'I need help today',
          published_at: new Date().toISOString(),
          author_display_name: 'Fixture author',
        })
        .select('id')
        .single(),
    )
    await checked(
      service.from('campaign_comments').insert([
        ...campaigns.map((c) => ({
          workspace_id: workspace,
          campaign_id: c.id,
          comment_id: source,
        })),
        {
          workspace_id: workspace,
          campaign_id: campaigns[0].id,
          comment_id: unresolved.id,
        },
      ]),
    )
    for (const c of campaigns)
      await rpc('assign_keyword_profile', {
        p_campaign: c.id,
        p_profile: profile.keyword_profile_id,
      })
    await Promise.all(
      campaigns.map((c) => rpc('reprocess_campaign_comments', { p_campaign: c.id })),
    )
    assert.equal((await list('unresolved')).length, 1)
    assert.equal((await list('known')).length, 2)
    const [person] = await rpc('prospect_page', {
      p_workspace: workspace,
      p_kind: 'people',
    })
    assert.equal(person.campaigns, 3)
    assert.equal(person.discoveries, 3)
    const [candidate] = await list('resolved')
    for (const table of ['people', 'campaign_people', 'potential_engagements']) {
      assert.ok(
        (
          await checked(
            readers.member.from(table).select('id').eq('workspace_id', workspace),
          )
        ).length,
      )
      assert.deepEqual(
        await checked(
          readers.outsider.from(table).select('id').eq('workspace_id', workspace),
        ),
        [],
      )
      assert.equal(
        (await readers.anonymous.from(table).select('id').eq('workspace_id', workspace))
          .error?.code,
        '42501',
      )
    }
    assert.equal(
      (
        await readers.member
          .from('potential_engagements')
          .update({ status: 'REVIEWED' })
          .eq('id', candidate.id)
      ).error?.code,
      '42501',
    )
    assert.equal(
      (
        await readers.outsider.rpc('review_prospect', {
          p_workspace: workspace,
          p_id: candidate.id,
          p_status: 'DISMISSED',
        })
      ).error?.code,
      '42501',
    )
    assert.equal(
      (
        await readers.member.rpc('review_prospect', {
          p_workspace: workspace,
          p_id: candidate.id,
          p_status: 'DISMISSED',
        })
      ).error?.code,
      '42501',
    )
    assert.equal(
      (
        await readers.outsider.rpc('prospect_page', {
          p_kind: 'people',
          p_workspace: workspace,
          p_person: person.id,
        })
      ).error?.code,
      '42501',
    )
    const report = await rpc('backfill_prospects', { p_workspace: workspace })
    assert.deepEqual(report, {
      processed: 4,
      peopleCreated: 0,
      peopleReused: 3,
      unresolved: 1,
      membershipsCreated: 0,
      candidatesCreated: 0,
      duplicatesAvoided: 4,
    })
    console.info('Phase 5 hosted fixture', report)
    if (process.argv.includes('--refresh-person')) {
      const invoke = (action, body) =>
        checked(
          owner.client.functions.invoke('youtube', {
            body: { workspaceId: workspace, action, ...body },
          }),
        )
      await checked(
        service.from('youtube_connections').insert({
          workspace_id: workspace,
          connected_by_user_id: owner.user.id,
          youtube_channel_id: 'phase5-fixture',
          connection_status: 'CONNECTED',
          encrypted_refresh_token: 'fixture',
          encryption_key_version: 'fixture',
        }),
      )
      for (const control of ['all', 'scanning'])
        await invoke('control', { control, paused: false })
      assert.deepEqual((await invoke('refreshPerson', { id: person.id })).data, {
        refreshed: true,
      })
      assert.deepEqual((await invoke('refreshPerson', { id: person.id })).data, {
        refreshed: false,
      })
      const saved = await checked(
        service
          .from('people')
          .select('id,profile_last_refreshed_at,channel_title')
          .eq('workspace_id', workspace)
          .eq('youtube_channel_id', fixtureChannel)
          .single(),
      )
      assert.equal(saved.id, person.id)
      assert.ok(saved.profile_last_refreshed_at)
      assert.ok(saved.channel_title)
      const attempts = await checked(
        service
          .from('api_quota_usage')
          .select('method_name,charged_estimate')
          .eq('workspace_id', workspace)
          .eq('purpose', 'PROFILE_REFRESH'),
      )
      assert.deepEqual(attempts, [{ method_name: 'channels.list', charged_estimate: 1 }])
      console.info(
        'One known channel refreshed, one general unit charged, repeat skipped.',
      )
    }
  } finally {
    await checked(
      service
        .from('campaigns')
        .delete()
        .eq('workspace_id', workspace)
        .in(
          'id',
          campaigns.map((c) => c.id),
        ),
    )
  }
}
