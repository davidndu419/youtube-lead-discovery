import { RadioTower, MessageSquareText, Check, ArrowDown } from 'lucide-react'
import { Link, Outlet } from 'react-router-dom'
export function AuthLayout() {
  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-2">
      <section className="hidden flex-col justify-between bg-[#131f39] p-14 text-white lg:flex">
        <Link className="brand" to="/sign-in">
          <span>
            <RadioTower size={21} />
          </span>
          SignalDesk
        </Link>
        <div className="mx-auto max-w-md space-y-6">
          <p className="eyebrow !text-indigo-200">YouTube workspace</p>
          <h2 className="text-4xl font-semibold tracking-tight">
            Keep the conversation in context.
          </h2>
          <p className="text-slate-300">
            Organize videos, review public comments and prepare replies with your team.
          </p>
          <div className="rounded-xl border border-white/15 bg-white/5 p-6">
            <p className="lineup">
              <MessageSquareText /> Review a public comment
            </p>
            <ArrowDown className="my-3 text-indigo-300" />
            <p className="lineup">
              <Check /> Check the audience and exact wording
            </p>
          </div>
        </div>
        <p className="text-sm text-slate-300">Replies appear publicly on YouTube.</p>
      </section>
      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <Link className="brand mb-10 lg:hidden" to="/sign-in">
            <span>
              <RadioTower size={21} />
            </span>
            SignalDesk
          </Link>
          <Outlet />
        </div>
      </section>
    </main>
  )
}
