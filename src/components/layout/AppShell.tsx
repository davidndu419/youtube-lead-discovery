import { Recovery } from '@/app/Recovery'
import { Suspense } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { LogOut, Menu, UserRound, X } from 'lucide-react'
import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'

import { navigationItems } from '@/app/navigation'
import { Button } from '@/components/ui/Button'
import { useAuth } from '@/features/auth/AuthProvider'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { QuotaStatusBanner } from '@/features/youtube/QuotaStatusBanner'
import { Bell, RadioTower, PanelLeft } from 'lucide-react'
import { Link } from 'react-router-dom'

function Brand() {
  return (
    <Link to="/" className="brand">
      <span>
        <RadioTower size={21} />
      </span>
      <b>SignalDesk</b>
    </Link>
  )
}
function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const groups = [
    ['Workspace', [0, 2, 1, 3, 4, 5, 6]],
    ['Preferences', [12, 13]],
    ['Tools', [7, 10, 8, 9, 11]],
  ] as const
  return (
    <nav aria-label="Primary navigation">
      {groups.map(([title, indices]) => (
        <section key={title}>
          <small>{title}</small>
          {indices.map((index) => {
            const item = navigationItems[index]!
            const Icon = item.icon
            return (
              <NavLink
                key={item.path}
                title={item.label}
                aria-label={item.label}
                end={item.path === '/'}
                to={item.path}
                onClick={onNavigate}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </section>
      ))}
    </nav>
  )
}
export function AppShell() {
  const [compact, collapse] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const currentItem =
    navigationItems.find(
      (item) =>
        item.path === location.pathname ||
        (item.path !== '/' && location.pathname.startsWith(item.path + '/')),
    ) ?? navigationItems[0]
  const auth = useAuth()
  const workspace = useWorkspace()
  const [signOutError, setSignOutError] = useState<string>()

  async function signOut() {
    setSignOutError(undefined)
    try {
      await auth.signOut()
    } catch {
      setSignOutError('Sign out could not be completed. Please retry.')
    }
  }

  return (
    <div className={'desk ' + (compact ? 'compact' : '')}>
      <a
        className="fixed top-3 left-3 z-50 -translate-y-20 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-950 shadow-lg focus:translate-y-0"
        href="#main-content"
      >
        Skip to content
      </a>

      <aside className="rail fixed inset-y-0 left-0 z-20 hidden flex-col lg:flex">
        <div className="px-5 py-6">
          <Brand />
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <Navigation />
        </div>
        <footer>
          <button
            onClick={() => collapse(!compact)}
            aria-label={compact ? 'Expand navigation' : 'Collapse navigation'}
            aria-expanded={!compact}
          >
            <PanelLeft size={18} />
            <span>Collapse sidebar</span>
          </button>
        </footer>
      </aside>

      <div className="bodyArea">
        <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex min-h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <Dialog.Root onOpenChange={setMobileOpen} open={mobileOpen}>
                <Dialog.Trigger asChild>
                  <Button
                    aria-label="Open navigation menu"
                    className="lg:hidden"
                    size="icon"
                    variant="secondary"
                  >
                    <Menu aria-hidden="true" className="size-5" />
                  </Button>
                </Dialog.Trigger>
                <Dialog.Portal>
                  <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-sm lg:hidden" />
                  <Dialog.Content className="rail fixed inset-y-0 left-0 z-50 flex !w-[min(88vw,20rem)] flex-col shadow-2xl outline-none lg:hidden">
                    <Dialog.Title className="sr-only">
                      Application navigation
                    </Dialog.Title>
                    <Dialog.Description className="sr-only">
                      Choose a destination in SignalDesk.
                    </Dialog.Description>
                    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4">
                      <Brand />
                      <Dialog.Close asChild>
                        <Button
                          aria-label="Close navigation menu"
                          className="!text-white"
                          size="icon"
                          variant="ghost"
                        >
                          <X aria-hidden="true" className="size-5" />
                        </Button>
                      </Dialog.Close>
                    </div>
                    <div className="flex-1 overflow-y-auto px-3 py-4">
                      <Navigation onNavigate={() => setMobileOpen(false)} />
                    </div>
                  </Dialog.Content>
                </Dialog.Portal>
              </Dialog.Root>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-950">
                  {currentItem?.label ?? 'SignalDesk'}
                </p>
                <p className="hidden truncate text-xs text-slate-500 sm:block">
                  {workspace.workspace?.name}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/settings#publishing"
                className="hidden text-sm font-semibold text-slate-600 sm:block"
              >
                Publishing controls
              </Link>
              <Link
                aria-label="View notifications"
                className="grid size-10 place-items-center"
                to="/notifications"
              >
                <Bell size={19} />
              </Link>
              <details className="relative">
                <summary
                  aria-label="Open account menu"
                  className="grid size-10 cursor-pointer list-none place-items-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none"
                >
                  <UserRound aria-hidden="true" className="size-4.5" />
                </summary>
                <div className="absolute top-12 right-0 z-30 w-72 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
                  <p className="truncate text-sm font-semibold text-slate-950">
                    {auth.user?.email ?? 'Signed-in user'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {workspace.workspace?.name} · {workspace.role}
                  </p>
                  {signOutError ? (
                    <p className="mt-2 text-xs text-red-700" role="alert">
                      {signOutError}
                    </p>
                  ) : null}
                  <Button
                    className="mt-3 w-full"
                    onClick={() => void signOut()}
                    size="compact"
                    variant="secondary"
                  >
                    <LogOut aria-hidden="true" className="size-4" />
                    Sign out
                  </Button>
                </div>
              </details>
            </div>
          </div>
          <QuotaStatusBanner />
        </header>

        <main
          className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
          id="main-content"
        >
          <Recovery key={location.pathname}>
            <Suspense fallback={<p role="status">Loading page...</p>}>
              <Outlet />
            </Suspense>
          </Recovery>
        </main>
      </div>
    </div>
  )
}
