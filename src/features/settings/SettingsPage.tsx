import { useState } from 'react'

import { useAuth } from '@/features/auth/AuthProvider'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'

export function SettingsPage() {
  const auth = useAuth()
  const context = useWorkspace()
  const [workspaceName, setWorkspaceName] = useState(context.workspace?.name ?? '')
  const [preferredLanguage, setPreferredLanguage] = useState(
    context.settings?.preferred_language ?? 'en',
  )
  const [manualThreshold, setManualThreshold] = useState(
    context.settings?.manual_score_threshold ?? 60,
  )
  const [publishPaused, setPublishPaused] = useState(
    context.settings?.global_publish_pause ?? true,
  )
  const [message, setMessage] = useState<string>()
  const [saving, setSaving] = useState(false)

  if (!context.workspace || !context.settings || !context.role || !auth.user) return null
  const canManage = context.capabilities.includes('settings.manage')

  async function save() {
    setSaving(true)
    setMessage(undefined)
    try {
      await Promise.all([
        context.updateWorkspaceName(workspaceName.trim()),
        context.updateSettings({
          preferred_language: preferredLanguage,
          manual_score_threshold: manualThreshold,
          global_publish_pause: publishPaused,
        }),
      ])
      setMessage('Settings saved securely.')
    } catch {
      setMessage('Settings could not be saved. Your previous values remain active.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-labelledby="settings-title" className="max-w-4xl space-y-6">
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
            <input
              className="mt-2 h-10 w-full rounded-xl border border-slate-300 px-3 font-normal outline-none focus:border-blue-600"
              disabled={!canManage}
              maxLength={10}
              onChange={(event) => setPreferredLanguage(event.target.value)}
              value={preferredLanguage}
            />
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
          <label className="flex items-center gap-3 self-end rounded-xl border border-slate-200 p-3 text-sm font-semibold text-slate-800">
            <input
              checked={publishPaused}
              disabled={!canManage}
              onChange={(event) => setPublishPaused(event.target.checked)}
              type="checkbox"
            />{' '}
            Global publishing pause
          </label>
        </div>
        <div className="mt-5 flex items-center gap-3">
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
