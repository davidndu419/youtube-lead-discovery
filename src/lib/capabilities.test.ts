import { capabilitiesForRole, hasCapability, isWorkspaceRole } from './capabilities'

describe('workspace capabilities', () => {
  it('centralizes owner, admin and member permissions', () => {
    expect(hasCapability('owner', 'members.manage')).toBe(true)
    expect(hasCapability('admin', 'campaigns.manage')).toBe(true)
    expect(hasCapability('admin', 'settings.manage')).toBe(false)
    expect(hasCapability('member', 'workspace.read')).toBe(true)
    expect(hasCapability('member', 'publishing.manage')).toBe(false)
  })

  it('rejects unknown roles and does not invent capabilities', () => {
    expect(isWorkspaceRole('owner')).toBe(true)
    expect(isWorkspaceRole('superadmin')).toBe(false)
    expect(capabilitiesForRole('member')).toEqual(['workspace.read', 'settings.read'])
  })
})
