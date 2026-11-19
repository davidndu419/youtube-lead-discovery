import { Construction } from 'lucide-react'

import { type NavigationItem } from '@/app/navigation'
import { Card } from '@/components/ui/Card'

export function PlaceholderPage({ item }: { item: NavigationItem }) {
  const Icon = item.icon

  return (
    <section aria-labelledby="page-title" className="max-w-3xl">
      <div className="flex items-center gap-3">
        <div className="grid size-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
          <Icon aria-hidden="true" className="size-5" />
        </div>
        <div>
          <p className="text-xs font-semibold tracking-wider text-blue-700 uppercase">
            Planned destination
          </p>
          <h1
            className="text-2xl font-bold tracking-tight text-slate-950"
            id="page-title"
          >
            {item.label}
          </h1>
        </div>
      </div>

      <Card className="mt-6 p-6 sm:p-8">
        <Construction aria-hidden="true" className="size-8 text-amber-600" />
        <h2 className="mt-4 text-lg font-semibold text-slate-950">Not implemented yet</h2>
        <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600">
          {item.description}
        </p>
        <p className="mt-4 text-sm leading-6 text-slate-500">
          This route exists so the final information architecture can be reviewed. It
          contains no mock business data and will be activated only in its approved
          development phase.
        </p>
      </Card>
    </section>
  )
}
