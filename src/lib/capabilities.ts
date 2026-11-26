export const workspaceRoles = ['owner', 'admin', 'member'] as const
export type WorkspaceRole = (typeof workspaceRoles)[number]

export const workspaceCapabilities = [
  'workspace.read',
  'settings.read',
  'settings.manage',
  'audit.read',
  'members.manage',
  'campaigns.manage',
  'publishing.manage',
  'integrations.manage',
  'workspace.delete',
] as const

export type WorkspaceCapability = (typeof workspaceCapabilities)[number]

const capabilitiesByRole: Record<WorkspaceRole, ReadonlySet<WorkspaceCapability>> = {
  owner: new Set(workspaceCapabilities),
  admin: new Set([
    'workspace.read',
    'settings.read',
    'audit.read',
    'campaigns.manage',
    'publishing.manage',
  ]),
  member: new Set(['workspace.read', 'settings.read']),
}

export function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return typeof value === 'string' && workspaceRoles.includes(value as WorkspaceRole)
}

export function hasCapability(role: WorkspaceRole, capability: WorkspaceCapability) {
  return capabilitiesByRole[role].has(capability)
}

export function capabilitiesForRole(role: WorkspaceRole) {
  return workspaceCapabilities.filter((capability) => hasCapability(role, capability))
}
