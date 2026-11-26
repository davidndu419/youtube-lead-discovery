import { ArrowRight, Database, ShieldCheck, UserRoundCheck } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { StatusPill } from '@/components/ui/StatusPill'
import { useAuth } from '@/features/auth/AuthProvider'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'

const foundations = [
  {
    title: 'Authenticated account',
    description:
      'Your Supabase session is restored and refreshed securely in this browser.',
    icon: UserRoundCheck,
  },
  {
    title: 'Supabase structure',
    description:
      'Your workspace, membership and safe settings are loaded from Cloud DEV.',
    icon: Database,
  },
  {
    title: 'Security first',
    description:
      'Database row policies remain authoritative even when browser routes are bypassed.',
    icon: ShieldCheck,
  },
]

export function FoundationDashboard() {
  const auth = useAuth()
  const workspace = useWorkspace()

  return (
    <div className="space-y-8">
      <section aria-labelledby="foundation-title" className="max-w-3xl">
        <StatusPill>Workspace ready</StatusPill>
        <h1
          className="mt-4 text-3xl font-bold tracking-tight text-balance text-slate-950 sm:text-4xl"
          id="foundation-title"
        >
          Welcome to {workspace.workspace?.name ?? 'your workspace'}.
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-pretty text-slate-600">
          You are signed in as {auth.user?.email ?? 'an authenticated user'} with the{' '}
          <strong>{workspace.role}</strong> role. Later product workflows remain
          intentionally unavailable until their approved implementation phases.
        </p>
        <div className="mt-6">
          <Button asChild>
            <Link to="/lead-discovery">
              View planned destinations
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </Button>
        </div>
      </section>

      <section aria-labelledby="foundation-capabilities">
        <h2
          className="text-sm font-semibold tracking-wider text-slate-500 uppercase"
          id="foundation-capabilities"
        >
          Phase 1 capabilities
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {foundations.map((foundation) => {
            const Icon = foundation.icon
            return (
              <Card className="p-5" key={foundation.title}>
                <div className="grid size-10 place-items-center rounded-xl bg-blue-50 text-blue-700">
                  <Icon aria-hidden="true" className="size-5" />
                </div>
                <h3 className="mt-4 font-semibold text-slate-950">{foundation.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  {foundation.description}
                </p>
              </Card>
            )
          })}
        </div>
      </section>

      <Card className="flex flex-col gap-4 border-amber-200 bg-amber-50 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-semibold text-amber-950">
            Product features are not active yet
          </h2>
          <p className="mt-1 text-sm leading-6 text-amber-900/80">
            Authentication and workspace isolation are active. YouTube connectivity,
            campaigns and processing begin only in their separately approved phases.
          </p>
        </div>
        <span className="shrink-0 text-xs font-bold tracking-wider text-amber-800 uppercase">
          Phase 2a approval required
        </span>
      </Card>
    </div>
  )
}
