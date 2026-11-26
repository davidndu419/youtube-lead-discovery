import { createClient, type User } from 'npm:@supabase/supabase-js@2.119.1'

export type WorkspaceRole = 'owner' | 'admin' | 'member'
export type WorkspaceCapability =
  | 'workspace.read'
  | 'settings.read'
  | 'settings.manage'
  | 'audit.read'
  | 'members.manage'
  | 'campaigns.manage'
  | 'publishing.manage'
  | 'integrations.manage'
  | 'workspace.delete'

const capabilityRoles: Record<WorkspaceCapability, readonly WorkspaceRole[]> = {
  'workspace.read': ['owner', 'admin', 'member'],
  'settings.read': ['owner', 'admin', 'member'],
  'settings.manage': ['owner'],
  'audit.read': ['owner', 'admin'],
  'members.manage': ['owner'],
  'campaigns.manage': ['owner', 'admin'],
  'publishing.manage': ['owner', 'admin'],
  'integrations.manage': ['owner'],
  'workspace.delete': ['owner'],
}

export interface AuthorizationContext {
  correlationId: string
  user: User
  userId: string
  workspaceId: string
  role: WorkspaceRole
  capabilities: readonly WorkspaceCapability[]
}

export class AuthorizationError extends Error {
  constructor(
    readonly status: 401 | 403 | 500,
    readonly code: string,
    message: string,
    readonly correlationId: string,
  ) {
    super(message)
    this.name = 'AuthorizationError'
  }
}

function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return value === 'owner' || value === 'admin' || value === 'member'
}

function bearerToken(request: Request, correlationId: string) {
  const authorization = request.headers.get('authorization')
  const match = authorization?.match(/^Bearer\s+([^\s]+)$/i)
  if (!match?.[1]) {
    throw new AuthorizationError(
      401,
      'AUTHENTICATION_REQUIRED',
      'A valid session is required.',
      correlationId,
    )
  }
  return match[1]
}

export function correlationIdFor(request: Request) {
  const supplied = request.headers.get('x-correlation-id')
  return supplied && /^[0-9a-f-]{36}$/i.test(supplied) ? supplied : crypto.randomUUID()
}

export async function requireWorkspaceAuthorization(
  request: Request,
  workspaceId: string,
  requiredCapability: WorkspaceCapability = 'workspace.read',
): Promise<AuthorizationContext> {
  const correlationId = correlationIdFor(request)
  const token = bearerToken(request, correlationId)
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')

  if (!supabaseUrl || !anonKey) {
    throw new AuthorizationError(
      500,
      'SERVER_CONFIGURATION_ERROR',
      'Authorization is temporarily unavailable.',
      correlationId,
    )
  }

  if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) {
    throw new AuthorizationError(
      403,
      'WORKSPACE_ACCESS_DENIED',
      'Workspace access was denied.',
      correlationId,
    )
  }

  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: userData, error: userError } = await supabase.auth.getUser(token)

  if (userError || !userData.user) {
    throw new AuthorizationError(
      401,
      'INVALID_SESSION',
      'Your session is invalid or expired.',
      correlationId,
    )
  }

  const { data: membership, error: membershipError } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', userData.user.id)
    .maybeSingle()

  if (membershipError || !membership || !isWorkspaceRole(membership.role)) {
    throw new AuthorizationError(
      403,
      'WORKSPACE_ACCESS_DENIED',
      'Workspace access was denied.',
      correlationId,
    )
  }

  if (!capabilityRoles[requiredCapability].includes(membership.role)) {
    throw new AuthorizationError(
      403,
      'CAPABILITY_REQUIRED',
      'You do not have permission for this action.',
      correlationId,
    )
  }

  const capabilities = (Object.keys(capabilityRoles) as WorkspaceCapability[]).filter(
    (capability) => capabilityRoles[capability].includes(membership.role),
  )

  return {
    correlationId,
    user: userData.user,
    userId: userData.user.id,
    workspaceId,
    role: membership.role,
    capabilities,
  }
}
