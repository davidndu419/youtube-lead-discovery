import { Link } from 'react-router-dom'

import { useYouTubeStatus } from './youtube-api'

export function QuotaStatusBanner() {
  const { data } = useYouTubeStatus()
  if (
    !data ||
    (!data.quota &&
      !data.controls.all &&
      data.connection?.status !== 'REAUTHORIZATION_REQUIRED')
  )
    return null
  const quota = data.quota
  const warning =
    data.controls.all ||
    quota?.stopped === true ||
    data.connection?.status === 'REAUTHORIZATION_REQUIRED'
  if (!warning) return null
  return (
    <aside
      aria-label="YouTube status"
      className={`border-t px-4 py-2 text-xs sm:px-6 lg:px-8 ${warning ? 'bg-amber-50 text-amber-900' : 'bg-slate-50 text-slate-700'}`}
    >
      <Link className="font-semibold underline" to="/youtube-connection">
        YouTube
      </Link>
      {data.controls.all ? ' · All activity paused' : null}
      {data.connection?.status === 'REAUTHORIZATION_REQUIRED'
        ? ' · Reauthorization required'
        : null}
      {quota ? (
        <>
          {' · App measured: '}
          {quota.recorded.toLocaleString()} / {quota.limit.toLocaleString()} general units
          {' · Estimated remaining: '}
          {quota.remaining.toLocaleString()}
          {quota.stopped ? ' · Daily stop active' : null}
          {quota.resetsAt ? (
            <>
              {' '}
              · Resets{' '}
              <time dateTime={quota.resetsAt}>
                {new Intl.DateTimeFormat(undefined, {
                  timeZone: 'America/Los_Angeles',
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                  timeZoneName: 'short',
                }).format(new Date(quota.resetsAt))}
              </time>
            </>
          ) : null}
        </>
      ) : null}
    </aside>
  )
}
