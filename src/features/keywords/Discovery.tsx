import { useCampaignChoices } from '../campaigns/useCampaignChoices'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { CampaignRelevance } from './CampaignRelevance'
import { Button } from '@/components/ui/Button'
export default function Discovery() {
  const { workspace } = useWorkspace()
  const list = useCampaignChoices(workspace)
  const [campaign, pick] = useState('')
  const id = campaign || list.data?.campaigns[0]?.id
  return (
    <section className="stack">
      <div>
        <h1>Lead Discovery</h1>
        <p className="hint">
          Read stored comments and understand past decisions before opening an engagement.
        </p>
      </div>
      <p className="notice">
        Live qualification is restricted. Connecting a channel does not enable scoring or
        profiling.
      </p>
      {list.isPending ? (
        <p role="status">Loading campaigns…</p>
      ) : list.error ? (
        <p role="alert">
          Campaigns could not load.{' '}
          <Button onClick={() => void list.refetch()}>Retry</Button>
        </p>
      ) : id ? (
        <>
          <div className="tools">
            <label>
              Campaign{' '}
              <select value={id} onChange={(e) => pick(e.target.value)}>
                {list.data?.campaigns.map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <Link to={'/campaigns/' + id + '#relevant-comments'}>
              View discovery rules
            </Link>
          </div>
          <CampaignRelevance id={id} key={id} reviewOnly />
        </>
      ) : (
        <div className="panel">
          <h2>Start with a campaign</h2>
          <p className="hint">
            A campaign groups the videos and comments you want to review.
          </p>
          <Link to="/campaigns/new">Create a draft</Link>
        </div>
      )}
    </section>
  )
}
