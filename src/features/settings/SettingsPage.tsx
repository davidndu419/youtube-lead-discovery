import { Operations } from './Operations'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '@/features/auth/AuthProvider'
import {
  phase7Rpc,
  SUPPORTED_LANGUAGES,
  useTranslationStatus,
} from '@/features/translation/translation-api'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'

export function SettingsPage() {
  const auth = useAuth()
  const context = useWorkspace()
  const tStatus = useTranslationStatus(context.workspace?.id)
  const [workspaceName, setWorkspaceName] = useState(context.workspace?.name ?? '')
  const [preferredLanguage, setPreferredLanguage] = useState(
    context.settings?.preferred_language ?? 'en',
  )
  const [manualThreshold, setManualThreshold] = useState(
    context.settings?.manual_score_threshold ?? 60,
  )
  const [message, setMessage] = useState<string>()
  const [saving, setSaving] = useState(false)

  if (!context.workspace || !context.settings || !context.role || !auth.user) return null
  const canManage = context.capabilities.includes('settings.manage')

  async function save() {
    if (!context.workspace || !context.settings) return
    setSaving(true)
    setMessage(undefined)
    try {
      await Promise.all([
        context.updateWorkspaceName(workspaceName.trim()),
        context.updateSettings({
          manual_score_threshold: manualThreshold,
        }),
        preferredLanguage !== context.settings.preferred_language && tStatus.data
          ? phase7Rpc(context.workspace.id, 'configure', {
              enabled: tStatus.data.enabled,
              paused: tStatus.data.paused,
              provider: tStatus.data.provider,
              fallbackProvider: tStatus.data.fallbackProvider,
              autoFallback: tStatus.data.autoFallback,
              preferredLanguage,
              automaticTranslation: tStatus.data.automaticTranslation,
              outgoingEnabled: tStatus.data.outgoingEnabled,
              defaultReplyLanguage: tStatus.data.defaultReplyLanguage,
              charLimit: tStatus.data.charLimit,
              requestLimit: tStatus.data.requestLimit,
            })
          : Promise.resolve(),
      ])
      await context.refresh()
      setMessage('Settings saved securely.')
    } catch {
      setMessage(
        'Some changes could not be saved. Reload to verify the current settings.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <section
      aria-labelledby="settings-title"
      className="max-w-4xl min-w-0 space-y-6 [overflow-wrap:anywhere] [&_.grid>*]:min-w-0 [&_button]:whitespace-normal [&_input]:max-w-full [&_select]:max-w-full"
    >
      <div>
        <p className="text-sm font-semibold text-blue-700">Workspace controls</p>
        <h1
          className="mt-1 text-3xl font-bold tracking-tight text-slate-950"
          id="settings-title"
        >
          Settings
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Identity, authorization and safe application defaults for this workspace.
        </p>
      </div>

      <nav aria-label="Settings sections" className="tools lineup">
        <a href="#general">General</a>
        <Link to="/youtube-connection">Connections</Link>
        <a href="#publishing">Publishing and alerts</a>
        {canManage && (
          <>
            <a href="#health">Maintenance</a>
            <a href="#audit">Audit</a>
          </>
        )}
        <a href="#privacy">Privacy</a>
      </nav>
      <span id="general" />
      <Card className="grid gap-5 p-6 sm:grid-cols-3">
        <Identity label="Workspace" value={context.workspace.name} />
        <Identity label="Signed-in user" value={auth.user.email ?? auth.user.id} />
        <Identity label="Current role" value={context.role} />
      </Card>

      <Card className="p-6">
        <h2 className="text-lg font-semibold text-slate-950">Safe defaults</h2>
        <p className="mt-1 text-sm text-slate-600">
          Future integrations remain inactive even when their storage defaults are
          visible.
        </p>
        <dl className="mt-5 grid gap-4 sm:grid-cols-2">
          <Identity label="AI default mode" value={context.settings.ai_mode_default} />
          <Identity
            label="Translation"
            value={context.settings.translation_enabled ? 'Enabled' : 'Off'}
          />
          <Identity
            label="Default publishing mode"
            value={context.settings.default_publishing_mode}
          />
          <Identity
            label="Automatic publishing"
            value={context.settings.global_auto_publish_enabled ? 'Enabled' : 'Off'}
          />
        </dl>
      </Card>

      <Card className="p-6">
        <h2 className="text-lg font-semibold text-slate-950">Workspace preferences</h2>
        {!canManage ? (
          <p className="mt-2 text-sm text-amber-800">
            Only the workspace owner can change these settings.
          </p>
        ) : null}
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <label className="text-sm font-semibold text-slate-800">
            Workspace name
            <input
              className="mt-2 h-10 w-full rounded-xl border border-slate-300 px-3 font-normal outline-none focus:border-blue-600"
              disabled={!canManage}
              maxLength={120}
              onChange={(event) => setWorkspaceName(event.target.value)}
              value={workspaceName}
            />
          </label>
          <label className="text-sm font-semibold text-slate-800">
            Preferred language
            <select
              className="mt-2 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-normal outline-none focus:border-blue-600"
              disabled={!canManage}
              onChange={(event) => setPreferredLanguage(event.target.value)}
              value={preferredLanguage}
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} ({l.code})
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs font-normal text-slate-500">
              Manage full translation options in{' '}
              <Link className="text-blue-700" to="/translation-settings">
                Translation Settings
              </Link>
              .
            </span>
          </label>
          <label className="text-sm font-semibold text-slate-800">
            Manual Mode threshold
            <input
              className="mt-2 h-10 w-full rounded-xl border border-slate-300 px-3 font-normal outline-none focus:border-blue-600"
              disabled={!canManage}
              max={100}
              min={0}
              onChange={(event) => setManualThreshold(Number(event.target.value))}
              type="number"
              value={manualThreshold}
            />
          </label>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button
            disabled={!canManage || saving || !workspaceName.trim()}
            onClick={() => void save()}
          >
            {saving ? 'Saving…' : 'Save settings'}
          </Button>
          {message ? (
            <p className="text-sm text-slate-600" role="status">
              {message}
            </p>
          ) : null}
        </div>
      </Card>
      <Operations key={context.workspace.id} />
    </section>
  )
}

function Identity({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
        {label}
      </dt>
      <dd className="mt-1 text-sm font-semibold break-words text-slate-900">{value}</dd>
    </div>
  )
}
