import { ShieldCheck } from 'lucide-react'
import { Link, Outlet } from 'react-router-dom'

export function AuthLayout() {
  return (
    <main className="grid min-h-screen bg-slate-50 lg:grid-cols-[minmax(0,1fr)_minmax(28rem,0.8fr)]">
      <section className="hidden bg-slate-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Link className="text-lg font-black tracking-tight" to="/sign-in">
          SignalDesk
        </Link>
        <div className="max-w-xl">
          <ShieldCheck aria-hidden="true" className="size-10 text-blue-300" />
          <h1 className="mt-6 text-4xl font-bold tracking-tight text-balance">
            A private workspace for deliberate YouTube engagement.
          </h1>
          <p className="mt-4 max-w-lg text-base leading-7 text-slate-300">
            Every account begins with an isolated workspace. Database policies—not browser
            routes—enforce that boundary.
          </p>
        </div>
        <p className="text-sm text-slate-400">
          Phase 1 · Authentication and workspace isolation
        </p>
      </section>
      <section className="flex min-h-screen items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-md">
          <Link
            className="mb-8 inline-block text-lg font-black tracking-tight text-slate-950 lg:hidden"
            to="/sign-in"
          >
            SignalDesk
          </Link>
          <Outlet />
        </div>
      </section>
    </main>
  )
}
