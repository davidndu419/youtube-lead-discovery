import { useState, type FormEvent } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import {
  keywordRequest,
  useProfiles,
  type Entry,
  type Version,
  type Profile,
} from './keyword-api'

const path = '/keyword-management'
function Editor({
  profile,
  version,
  workspace,
  onSaved,
}: {
  profile?: Profile
  version?: Version
  workspace: string
  onSaved: () => Promise<void>
}) {
  const [entries, setEntries] = useState<Entry[]>(version?.entries ?? [])
  const [bulk, setBulk] = useState({ POSITIVE: '', EXCLUSION: '' })
  const [validation, setValidation] = useState('')
  const save = useMutation({
    mutationFn: async (form: HTMLFormElement) => {
      const data = new FormData(form)
      const name = data.get('name')
      const description = data.get('description')
      if (typeof name !== 'string' || typeof description !== 'string')
        throw new Error('Check the profile name and description.')
      await keywordRequest('save_keyword_draft', {
        p_workspace: workspace,
        p_name: name.trim(),
        p_description: description.trim(),
        p_entries: entries,
        p_profile: profile?.id,
        p_draft: version?.activated ? undefined : version?.id,
        p_threshold: Number(data.get('threshold')),
        p_question_enabled: data.has('question'),
        p_question_weight: Number(data.get('weight')),
      })
    },
    onSuccess: onSaved,
  })
  function add(kind: Entry['kind']) {
    const phrases = bulk[kind]
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
    const keys = [...entries.map((e) => e.phrase), ...phrases].map((s) =>
      s
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[\p{P}\s]+/gu, ' ')
        .trim(),
    )
    if (
      !phrases.length ||
      phrases.some((s) => s.length > 300) ||
      keys.includes('') ||
      new Set(keys).size !== keys.length
    ) {
      setValidation(
        'Enter distinct phrases of 1–300 characters. Case, punctuation and repeated spaces can make phrases equivalent.',
      )
      return
    }
    setEntries([
      ...entries,
      ...phrases.map((phrase) => ({
        phrase,
        kind,
        weight: kind === 'POSITIVE' ? 40 : -20,
        enabled: true,
        hard: false,
        mode: 'PHRASE' as const,
      })),
    ])
    setBulk({ ...bulk, [kind]: '' })
    setValidation('')
  }
  function update(i: number, change: Partial<Entry>) {
    setEntries(entries.map((e, j) => (j === i ? { ...e, ...change } : e)))
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (bulk.POSITIVE.trim() || bulk.EXCLUSION.trim()) {
      setValidation('Add the pasted phrases before saving.')
      return
    }
    save.mutate(e.currentTarget)
  }
  return (
    <form className="space-y-4" onSubmit={submit}>
      <h2>
        {version?.activated
          ? 'New draft from version ' + version.number
          : 'Draft configuration'}
      </h2>
      <label>
        Profile name
        <input required name="name" maxLength={120} defaultValue={profile?.name} />
      </label>
      <label>
        Description
        <textarea name="description" defaultValue={profile?.description ?? ''} />
      </label>
      {(['POSITIVE', 'EXCLUSION'] as const).map((kind) => (
        <fieldset key={kind} className="panel space-y-2">
          <legend>{kind === 'POSITIVE' ? 'Positive keywords' : 'Exclusions'}</legend>
          <label>
            One phrase per line
            <textarea
              value={bulk[kind]}
              onChange={(e) => setBulk({ ...bulk, [kind]: e.target.value })}
            />
          </label>
          <Button type="button" onClick={() => add(kind)}>
            Add {kind === 'POSITIVE' ? 'positive keywords' : 'exclusions'}
          </Button>
          {entries.map(
            (e, i) =>
              e.kind === kind && (
                <div
                  key={e.phrase}
                  className="flex flex-wrap items-center gap-3 border-t py-2"
                >
                  <strong>{e.phrase}</strong>
                  <label>
                    Weight
                    <input
                      type="number"
                      required
                      min={kind === 'POSITIVE' ? 0 : -100}
                      max={kind === 'POSITIVE' ? 100 : 0}
                      value={e.weight}
                      onChange={(x) => update(i, { weight: Number(x.target.value) })}
                    />
                  </label>
                  <label>
                    Match
                    <select
                      value={e.mode}
                      onChange={(x) =>
                        update(i, { mode: x.target.value as Entry['mode'] })
                      }
                    >
                      <option value="PHRASE">Whole phrase</option>
                      <option value="EXACT">Entire comment</option>
                    </select>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={e.enabled}
                      onChange={(x) => update(i, { enabled: x.target.checked })}
                    />{' '}
                    Enabled
                  </label>
                  {kind === 'EXCLUSION' && (
                    <label>
                      <input
                        type="checkbox"
                        checked={e.hard}
                        onChange={(x) => update(i, { hard: x.target.checked })}
                      />{' '}
                      Hard exclusion
                    </label>
                  )}
                  <Button
                    type="button"
                    onClick={() => setEntries(entries.filter((_, j) => j !== i))}
                  >
                    Remove {e.phrase}
                  </Button>
                </div>
              ),
          )}
        </fieldset>
      ))}
      <details className="panel">
        <summary>Advanced scoring rules</summary>
        <label>
          Relevance threshold
          <input
            name="threshold"
            type="number"
            required
            min="0"
            max="100"
            defaultValue={version?.threshold ?? 60}
          />
        </label>
        <label>
          <input
            name="question"
            type="checkbox"
            defaultChecked={version?.questionEnabled ?? false}
          />{' '}
          Score a question mark
        </label>
        <label>
          Question weight
          <input
            name="weight"
            type="number"
            required
            min="-100"
            max="100"
            defaultValue={version?.questionWeight ?? 0}
          />
        </label>
      </details>
      {(validation || save.error) && (
        <p role="alert">{validation || save.error?.message}</p>
      )}
      <Button disabled={save.isPending}>Save draft</Button>
    </form>
  )
}
export function KeywordManagement() {
  const { workspace, capabilities } = useWorkspace()
  const { id } = useParams()
  const nav = useNavigate()
  const cache = useQueryClient()
  const query = useProfiles(workspace?.id, id === 'new' ? undefined : id)
  const manage = capabilities.includes('campaigns.manage')
  const [editing, setEditing] = useState<string>()
  const profile = query.data?.find((p) => p.id === id)
  async function refresh() {
    await cache.invalidateQueries({ queryKey: ['keyword-profiles'] })
    setEditing(undefined)
  }
  const action = useMutation({
    mutationFn: (a: { version: string } | { archive: string }) =>
      'version' in a
        ? keywordRequest('activate_keyword_version', { p_version: a.version })
        : keywordRequest('archive_keyword_profile', { p_profile: a.archive }),
    onSuccess: refresh,
  })
  if (query.isLoading) return <p role="status">Loading keyword profiles…</p>
  if (query.error) return <p role="alert">{query.error.message}</p>
  if (id && id !== 'new' && !profile)
    return (
      <p>
        Profile unavailable. <Link to={path}>View profiles</Link>
      </p>
    )
  return (
    <section className="keyword-management space-y-4">
      <h1 className="text-3xl font-semibold">
        {profile?.name ?? (id === 'new' ? 'Create profile' : 'Keyword Management')}
      </h1>
      <p className="hint">
        Positive phrases can add weight. Exclusions reduce it or block a match entirely.
        Live qualification is restricted.
      </p>
      <Link to="/help#example">Explore a synthetic rule example</Link>
      {id && <Link to={path}>All profiles</Link>}
      {!id && (
        <>
          {manage && <Link to={path + '/new'}>Create profile</Link>}
          {!query.data?.length && (
            <p>
              No keyword profiles yet. Create a profile, add phrases and activate a
              version before assigning it to a campaign.
            </p>
          )}
          {query.data?.map((p) => (
            <Card key={p.id} className="space-y-2 p-4">
              <h2>
                <Link to={path + '/' + p.id}>{p.name}</Link>
              </h2>
              <p>
                {p.is_active ? 'Active' : p.current_version_id ? 'Archived' : 'Draft'} ·{' '}
                {p.version_number ? 'Version ' + p.version_number : 'Unpublished'} ·{' '}
                {p.positives} positive · {p.exclusions} exclusions
              </p>
              <p>Updated {new Date(p.updated_at).toLocaleString()}</p>
            </Card>
          ))}
        </>
      )}
      {id === 'new' && manage && workspace && (
        <Editor
          workspace={workspace.id}
          onSaved={async () => {
            await refresh()
            await nav(path)
          }}
        />
      )}
      {profile && (
        <>
          <p>{profile.description}</p>
          <p>
            {profile.is_active
              ? 'Active'
              : profile.current_version_id
                ? 'Archived'
                : 'Draft'}{' '}
            ·{' '}
            {profile.version_number
              ? 'Current version ' + profile.version_number
              : 'Unpublished'}
          </p>
          {manage && profile.is_active && (
            <Button
              disabled={action.isPending}
              onClick={() => action.mutate({ archive: profile.id })}
            >
              Archive profile
            </Button>
          )}
          <h2>Version history</h2>
          {profile.versions?.map((v) => (
            <Card className="space-y-2 p-4" key={v.id}>
              <h3>
                Version {v.number} ·{' '}
                {profile.current_version_id === v.id && profile.is_active
                  ? 'Current'
                  : v.activated
                    ? 'Historical'
                    : 'Draft'}
              </h3>
              <p>
                Created {new Date(v.created).toLocaleString()}
                {v.activated && ' · Activated ' + new Date(v.activated).toLocaleString()}
              </p>
              <p>
                Threshold {v.threshold} · Question rule{' '}
                {v.questionEnabled ? 'enabled' : 'disabled'} ({v.questionWeight})
              </p>
              <ul>
                {v.entries.map((e) => (
                  <li key={e.phrase}>
                    {e.phrase} · {e.kind === 'POSITIVE' ? 'Positive' : 'Exclusion'} ·{' '}
                    {e.mode === 'EXACT' ? 'Entire comment' : 'Whole phrase'} · Weight{' '}
                    {e.weight} · {e.enabled ? 'Enabled' : 'Disabled'}
                    {e.hard && ' · Hard exclusion'}
                  </li>
                ))}
              </ul>
              {manage && (
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => setEditing(editing === v.id ? undefined : v.id)}>
                    {v.activated ? 'Create new version' : 'Edit draft'}
                  </Button>
                  {!v.activated && (
                    <Button
                      disabled={action.isPending}
                      onClick={() => action.mutate({ version: v.id })}
                    >
                      Activate version {v.number}
                    </Button>
                  )}
                </div>
              )}
              {editing === v.id && manage && workspace && (
                <Editor
                  version={v}
                  profile={profile}
                  workspace={workspace.id}
                  onSaved={refresh}
                />
              )}
            </Card>
          ))}
        </>
      )}
      {action.error && <p role="alert">{action.error.message}</p>}
    </section>
  )
}
