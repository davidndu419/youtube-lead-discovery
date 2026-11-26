import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'

import { useAuth } from '@/features/auth/AuthProvider'
import {
  capabilitiesForRole,
  isWorkspaceRole,
  type WorkspaceCapability,
  type WorkspaceRole,
} from '@/lib/capabilities'
import { getSupabaseClient } from '@/lib/supabase'

export interface WorkspaceSummary {
  id: string
  name: string
  created_at: string
  updated_at: string
}

export interface AppSettings {
  workspace_id: string
  ai_mode_default: 'AI' | 'MANUAL'
  ai_primary_provider: string | null
  ai_fallback_provider: string | null
  automatic_ai_fallback: boolean
  translation_enabled: boolean
  translation_provider: string | null
  preferred_language: string
  automatic_translation: boolean
  default_reply_language: string
  default_publishing_mode: 'AUTOMATIC' | 'APPROVAL_REQUIRED' | 'MANUAL'
  manual_score_threshold: number
  global_auto_publish_enabled: boolean
  global_publish_pause: boolean
  created_at: string
  updated_at: string
}

type WorkspaceStatus = 'idle' | 'loading' | 'ready' | 'error'

interface WorkspaceContextValue {
  status: WorkspaceStatus
  workspace: WorkspaceSummary | null
  role: WorkspaceRole | null
  settings: AppSettings | null
  capabilities: readonly WorkspaceCapability[]
  error?: string
  refresh: () => Promise<void>
  updateSettings: (
    changes: Partial<
      Pick<
        AppSettings,
        'preferred_language' | 'manual_score_threshold' | 'global_publish_pause'
      >
    >,
  ) => Promise<void>
  updateWorkspaceName: (name: string) => Promise<void>
}

const WorkspaceContext = createContext<WorkspaceContextValue | undefined>(undefined)

export function WorkspaceProvider({ children }: PropsWithChildren) {
  const auth = useAuth()
  const [status, setStatus] = useState<WorkspaceStatus>('idle')
  const [workspace, setWorkspace] = useState<WorkspaceSummary | null>(null)
  const [role, setRole] = useState<WorkspaceRole | null>(null)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [error, setError] = useState<string>()

  const refresh = useCallback(async () => {
    if (!auth.user) {
      setStatus('idle')
      setWorkspace(null)
      setRole(null)
      setSettings(null)
      return
    }

    setStatus('loading')
    setError(undefined)
    const supabase = getSupabaseClient()

    const { data: bootstrap, error: bootstrapError } = await supabase.rpc(
      'ensure_user_workspace',
    )
    if (bootstrapError) {
      setError(
        'Your workspace could not be prepared. No data was changed outside your account.',
      )
      setStatus('error')
      return
    }

    const context = bootstrap[0]
    if (!context || !isWorkspaceRole(context.role)) {
      setError('No authorized workspace membership was found for this account.')
      setStatus('error')
      return
    }

    const [workspaceResult, settingsResult] = await Promise.all([
      supabase
        .from('workspaces')
        .select('id, name, created_at, updated_at')
        .eq('id', context.workspace_id)
        .single(),
      supabase
        .from('app_settings')
        .select('*')
        .eq('workspace_id', context.workspace_id)
        .single(),
    ])

    if (workspaceResult.error || settingsResult.error) {
      setError('Your authorized workspace could not be loaded. Please retry.')
      setStatus('error')
      return
    }

    setWorkspace(workspaceResult.data)
    setSettings(settingsResult.data as AppSettings)
    setRole(context.role)
    setStatus('ready')
  }, [auth.user])

  useEffect(() => {
    queueMicrotask(() => void refresh())
  }, [refresh])

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      status,
      workspace,
      role,
      settings,
      capabilities: role ? capabilitiesForRole(role) : [],
      error,
      refresh,
      async updateSettings(changes) {
        if (!workspace || role !== 'owner') throw new Error('Owner capability required.')
        const result = await getSupabaseClient()
          .from('app_settings')
          .update(changes)
          .eq('workspace_id', workspace.id)
          .select('*')
          .single()
        if (result.error) throw new Error('Settings could not be saved.')
        setSettings(result.data as AppSettings)
      },
      async updateWorkspaceName(name) {
        if (!workspace || role !== 'owner') throw new Error('Owner capability required.')
        const result = await getSupabaseClient()
          .from('workspaces')
          .update({ name })
          .eq('id', workspace.id)
          .select('id, name, created_at, updated_at')
          .single()
        if (result.error) throw new Error('Workspace name could not be saved.')
        setWorkspace(result.data)
      },
    }),
    [error, refresh, role, settings, status, workspace],
  )

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useWorkspace() {
  const context = useContext(WorkspaceContext)
  if (!context) throw new Error('useWorkspace must be used within WorkspaceProvider.')
  return context
}
