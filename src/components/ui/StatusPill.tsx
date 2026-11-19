import { CheckCircle2 } from 'lucide-react'

export function StatusPill({ children }: { children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200 ring-inset">
      <CheckCircle2 aria-hidden="true" className="size-3.5" />
      {children}
    </span>
  )
}
