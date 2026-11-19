import { ArrowRight, Braces, Database, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { StatusPill } from '@/components/ui/StatusPill'

const foundations = [
  {
    title: 'Typed application shell',
    description:
      'React, strict TypeScript, routing and server-state foundations are ready.',
    icon: Braces,
  },
  {
    title: 'Supabase structure',
    description:
      'Local configuration, migrations and Edge Function boundaries are established.',
    icon: Database,
  },
  {
    title: 'Security first',
    description:
      'Secrets, structured errors and future workspace isolation have explicit boundaries.',
    icon: ShieldCheck,
  },
]

export function FoundationDashboard() {
  return (
    <div className="space-y-8">
      <section aria-labelledby="foundation-title" className="max-w-3xl">
        <StatusPill>Foundation ready</StatusPill>
        <h1
          className="mt-4 text-3xl font-bold tracking-tight text-balance text-slate-950 sm:text-4xl"
          id="foundation-title"
        >
          A reliable base for YouTube lead discovery.
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-pretty text-slate-600">
          Phase 0 establishes the application structure and engineering guardrails.
          Product workflows remain intentionally unavailable until their approved
          implementation phases.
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
          Phase 0 capabilities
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
            Authentication, YouTube connectivity, campaigns and processing begin only
            after the next phase is approved.
          </p>
        </div>
        <span className="shrink-0 text-xs font-bold tracking-wider text-amber-800 uppercase">
          Phase 1 approval required
        </span>
      </Card>
    </div>
  )
}
