import { useCampaignChoices } from '../campaigns/useCampaignChoices'
import { Activity } from '@/features/settings/Operations'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  Check,
  Circle,
  RadioTower,
  ListChecks,
  ShieldCheck,
  Plus,
  MessagesSquare,
} from 'lucide-react'
import { useState } from 'react'

import { useProfiles } from '@/features/keywords/keyword-api'
import { useYouTubeStatus } from '@/features/youtube/youtube-api'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { Button } from '@/components/ui/Button'

export function Setup({ guide = false }: { guide?: boolean }) {
  const { workspace, capabilities } = useWorkspace()
  const youtube = useYouTubeStatus()
  const rules = useProfiles(workspace?.id)
  const campaigns = useCampaignChoices(workspace)
  const key = 'setup-v1-' + workspace?.id
  const [closed, setClosed] = useState(() => localStorage.getItem(key) === 'dismissed')
  const connected = youtube.data?.connection?.status === 'CONNECTED'
  const first = campaigns.data?.campaigns[0]
  const manager = capabilities.includes('campaigns.manage')
  const checklist = [
    {
      name: 'Review channel access',
      url: '/youtube-connection',
      done: connected,
      note: connected
        ? 'Connected to ' + youtube.data?.connection?.title
        : 'Check who can read or reply. You can prepare drafts first.',
    },
    {
      name: 'Create a campaign',
      url: manager ? '/campaigns/new' : '/campaigns',
      done: !!first,
      note: first
        ? first.name
        : manager
          ? 'Choose a goal and schedule. Saving does not start a scan.'
          : 'Ask an owner or admin to prepare a campaign.',
    },
    {
      name: 'Set up discovery rules',
      url: '/keyword-management',
      done: !!rules.data?.some((p) => p.is_active),
      note: 'Publish a keyword profile, then assign it inside a campaign.',
    },
    {
      name: 'Review the campaign',
      url: first ? '/campaigns/' + first.id : '/campaigns',
      done: false,
      note: 'Check videos and manual rules. Live qualification is restricted.',
    },
  ]
  if (!guide && closed)
    return (
      <Link className="panel lineup" to="/help">
        <ListChecks size={18} /> Revisit setup and guided example{' '}
        <ArrowUpRight size={16} />
      </Link>
    )
  return (
    <section className="panel">
      <div className="pagehead">
        <div>
          <span className="eyebrow">Workspace setup</span>
          <h2>Get started</h2>
        </div>
        {!guide && (
          <Button
            variant="ghost"
            onClick={() => {
              setClosed(true)
              localStorage.setItem(key, 'dismissed')
            }}
          >
            Hide checklist
          </Button>
        )}
      </div>
      {(rules.error ?? youtube.error ?? campaigns.error) && (
        <p role="status">Some setup checks are unavailable. Open each step to verify.</p>
      )}
      {checklist.map((s, i) => (
        <Link className="jump" key={s.name} to={s.url}>
          <span className={'chip ' + (s.done ? 'done' : '')}>
            {s.done ? <Check aria-label="Complete" size={18} /> : i + 1}
          </span>
          <div>
            <strong className="text-slate-900">{s.name}</strong>
            <p className="hint font-normal">{s.note}</p>
          </div>
          <ArrowUpRight size={17} />
        </Link>
      ))}
      {guide && (
        <Button
          variant="secondary"
          onClick={() => {
            setClosed(!closed)
            localStorage.setItem(key, closed ? 'shown' : 'dismissed')
          }}
        >
          {closed ? 'Restore checklist on overview' : 'Hide checklist on overview'}
        </Button>
      )}
    </section>
  )
}
export function FoundationDashboard() {
  const { workspace, capabilities } = useWorkspace()
  const yt = useYouTubeStatus()
  return (
    <div className="stack">
      <div className="pagehead !mb-0">
        <div>
          <span className="eyebrow">Overview</span>
          <h1>Welcome to {workspace?.name ?? 'your workspace'}.</h1>
          <p>Check activity and choose what to work on next.</p>
        </div>
        {capabilities.includes('campaigns.manage') && (
          <Button asChild>
            <Link to="/campaigns/new">
              <Plus size={17} />
              New campaign
            </Link>
          </Button>
        )}
      </div>
      <Activity />
      <div className="cols">
        <Setup />
        <div className="stack">
          <section className="panel">
            <h2>Needs attention</h2>
            <Link className="jump mt-3" to="/youtube-connection">
              <RadioTower size={19} />
              <div>
                {yt.data?.connection?.status === 'CONNECTED'
                  ? 'Channel connected'
                  : yt.data
                    ? 'Review YouTube access'
                    : 'Check channel status'}
              </div>
              <ArrowUpRight size={16} />
            </Link>
            <div className="notice">
              <strong className="lineup">
                <ShieldCheck size={18} />
                Live qualification is restricted
              </strong>
              <p className="mt-2">
                You can prepare campaigns and review available records. Connecting a
                channel will not unlock scoring, profiling or AI.
              </p>
            </div>
            <Link to="/help#example" className="jump mt-3 !pb-0">
              <MessagesSquare size={18} />
              Try the guided example
            </Link>
          </section>
          <Link className="panel lineup" to="/settings#publishing">
            <Circle size={14} /> Manage publishing and safety
          </Link>
        </div>
      </div>
    </div>
  )
}
