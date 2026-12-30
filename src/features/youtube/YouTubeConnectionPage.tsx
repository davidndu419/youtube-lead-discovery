import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'

import {
  googleAuthorizationUrl,
  revocationUnconfirmed,
  useYouTubeStatus,
  youtubeAction,
} from './youtube-api'

const callbackMessages: Record<string, string> = {
  WRITE_SCOPE_REQUIRED:
    'Google did not grant reply permission. Enable YouTube Replies to try again.',
  connected: 'YouTube channel verified and connected.',
  OAUTH_CANCELLED: 'Google consent was cancelled. You can try again when ready.',
  OAUTH_STATE_INVALID:
    'This connection link expired or was already used. Start a new connection.',
  TOKEN_EXCHANGE_FAILED: 'Google could not complete the connection. Start again.',
  REFRESH_TOKEN_MISSING:
    'Google did not grant offline access. Reconnect and grant the requested access.',
  CHANNEL_MISSING:
    'No YouTube channel was found. Choose the account with the intended channel.',
  MULTIPLE_CHANNELS:
    'More than one YouTube channel was returned. Select the intended channel and try again.',
  CONNECTION_ACTIVE: 'Disconnect the current channel before connecting another channel.',
  CONNECTION_CHANGED: 'The connection changed. Start again.',
  REAUTHORIZATION_REQUIRED:
    'Google authorization is required again. Reconnect the intended channel.',
  WORKLOAD_PAUSED: 'All YouTube activity is paused.',
  GOOGLE_CONFIGURATION_MISSING: 'Google OAuth has not been configured.',
  QUOTA_CONFIGURATION_MISSING: 'YouTube quota configuration is unavailable.',
  DAILY_LIMIT_REACHED: 'The YouTube quota limit was reached. Wait for the Pacific reset.',
  PROVIDER_QUOTA_EXHAUSTED: 'Google reported that YouTube quota is exhausted.',
  PROVIDER_OUTAGE: 'YouTube is temporarily unavailable. Try again later.',
  NETWORK_TIMEOUT: 'Google did not respond in time. Start again.',
}

export function YouTubeConnectionPage() {
  const cache = useQueryClient()
  const { workspace, capabilities, role } = useWorkspace()
  const status = useYouTubeStatus()
  const [params, setParams] = useSearchParams()
  const [pending, setPending] = useState(false)
  const [confirmation, setConfirmation] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const result = params.get('result')
  const connection = status.data?.connection
  const connected = connection?.status === 'CONNECTED'
  const needsConsent = connection?.status === 'REAUTHORIZATION_REQUIRED'
  const canConnect = capabilities.includes('integrations.manage')
  const canPause = role === 'owner' || role === 'admin'
  const connectionLabel = connected
    ? 'Connected'
    : needsConsent
      ? 'Reauthorization required'
      : 'Disconnected'

  async function act(action: string, fields?: Record<string, unknown>) {
    if (!workspace) return
    setParams({}, { replace: true })
    setPending(true)
    setNotice(undefined)
    try {
      const data = await youtubeAction(workspace.id, action, fields)
      if (action === 'connect') {
        window.location.assign(googleAuthorizationUrl(data))
        return
      }
      if (action === 'verify')
        setNotice({ text: 'The connected YouTube channel was verified.' })
      if (action === 'disconnect') {
        cache.removeQueries({ type: 'inactive' })
        setConfirmation(false)
        setNotice({
          text: revocationUnconfirmed(data)
            ? 'Disconnected locally. Google revocation could not be confirmed. Review third-party access in your Google Account.'
            : 'YouTube disconnected.',
        })
      }
    } catch (error) {
      setNotice({
        text:
          error instanceof Error && error.name !== 'ZodError'
            ? error.message
            : 'The YouTube operation could not be completed.',
        error: true,
      })
    } finally {
      if (action !== 'connect') await status.refetch()
      setPending(false)
    }
  }

  return (
    <section className="max-w-3xl space-y-5" aria-labelledby="youtube-heading">
      <h1 id="youtube-heading" className="text-3xl font-bold tracking-tight">
        YouTube Connection
      </h1>
      <p className="hint">
        A connection does not authorize qualification or profiling. YouTube policy review
        remains open.
      </p>
      {notice ? <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p> : null}
      {result && !notice && (result !== 'connected' || connected) ? (
        <p role={result === 'connected' ? 'status' : 'alert'}>
          {Object.hasOwn(callbackMessages, result)
            ? callbackMessages[result]
            : 'The YouTube connection could not be completed. Try again.'}
        </p>
      ) : null}
      {status.isPending ? <p role="status">Checking connection…</p> : null}
      {status.isError ? (
        <div className="space-y-3">
          <p role="alert">The YouTube connection status could not be loaded.</p>
          <Button onClick={() => void status.refetch()} variant="secondary">
            Retry
          </Button>
        </div>
      ) : null}
      {status.data ? (
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">{connectionLabel}</h2>
          {(connected || needsConsent) && connection ? (
            <div className="flex items-center gap-4">
              {connection.avatarUrl ? (
                <img
                  alt=""
                  className="size-12 rounded-full"
                  referrerPolicy="no-referrer"
                  src={connection.avatarUrl}
                />
              ) : null}
              <div className="min-w-0">
                <p className="font-semibold">{connection.title ?? 'YouTube channel'}</p>
                <p className="text-sm break-all text-slate-600">{connection.channelId}</p>
              </div>
            </div>
          ) : null}
          {connected || needsConsent ? (
            <dl className="grid gap-2 text-sm text-slate-700">
              <div>
                <dt className="inline font-semibold">Channel read consent</dt>
                {' · '}
                <dd className="inline">
                  {status.data.capabilities.read ? 'Granted' : 'Required'}
                </dd>
              </div>
              <div>
                <dt className="inline font-semibold">Reply consent</dt>
                {' · '}
                <dd className="inline">
                  {status.data.capabilities.reply ? 'Granted' : 'Upgrade required'}
                </dd>
              </div>
              {connection?.verifiedAt ? (
                <div>
                  <dt className="inline font-semibold">Last verified</dt>
                  {' · '}
                  <dd className="inline">
                    <time dateTime={connection.verifiedAt}>
                      {new Date(connection.verifiedAt).toLocaleString()}
                    </time>
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : null}
          {!status.data.quota ? (
            <p className="text-sm text-amber-800">
              Google Cloud quota configuration is pending.
            </p>
          ) : null}
          {canConnect ? (
            <div className="flex flex-wrap gap-2">
              {connected && !status.data.capabilities.reply ? (
                <div className="w-full space-y-2">
                  <p>
                    Grant additional Google permission to publish public YouTube replies.
                  </p>
                  <Button
                    disabled={
                      pending ||
                      status.data.controls.all ||
                      !status.data.quota ||
                      status.data.quota.stopped
                    }
                    onClick={() => void act('connect', { enableReplies: true })}
                  >
                    Enable YouTube Replies
                  </Button>
                </div>
              ) : null}
              <Button
                disabled={
                  pending ||
                  status.data.controls.all ||
                  !status.data.quota ||
                  status.data.quota.stopped
                }
                onClick={() => void act('connect')}
              >
                {needsConsent
                  ? 'Reauthorize'
                  : connected
                    ? 'Reconnect'
                    : 'Connect YouTube'}
              </Button>
              {connected ? (
                <Button
                  disabled={
                    pending ||
                    status.data.controls.all ||
                    !status.data.quota ||
                    status.data.quota.stopped
                  }
                  onClick={() => void act('verify')}
                  variant="secondary"
                >
                  Verify channel
                </Button>
              ) : null}
              {!confirmation && (connected || needsConsent) ? (
                <Button
                  disabled={pending}
                  onClick={() => setConfirmation(true)}
                  variant="secondary"
                >
                  Disconnect
                </Button>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-slate-600">
              A workspace owner manages the connected channel.
            </p>
          )}
          {confirmation ? (
            <div className="space-y-3 rounded-xl bg-slate-50 p-4">
              <p className="text-sm">
                Disconnect YouTube? This removes local credentials, requests Google
                revocation, stops publishing and schedules removal of stored YouTube data.
                Existing public replies stay on YouTube.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button disabled={pending} onClick={() => void act('disconnect')}>
                  Confirm disconnect
                </Button>
                <Button
                  disabled={pending}
                  onClick={() => setConfirmation(false)}
                  variant="secondary"
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}
          {canPause ? (
            <Button
              disabled={pending}
              onClick={() =>
                void act('controls', {
                  ...status.data?.controls,
                  all: !status.data?.controls.all,
                })
              }
              variant="secondary"
            >
              {status.data.controls.all
                ? 'Resume YouTube activity'
                : 'Pause all YouTube activity'}
            </Button>
          ) : null}
        </Card>
      ) : null}
    </section>
  )
}
