'use client'
/**
 * Organisation: the company's departments → job functions → people, one department per row, each level collapsible,
 * with the same person actions as the user card in Users, plus a full hierarchy diagram.
 * The seven mandatory departments of a Portal Client cannot be renamed, switched off or deleted.
 */
import { type Role } from './PeopleAdmin'
import { useOrganisation } from './useOrganisation'
import OrgTop from './OrgTop'
import OrgTree from './OrgTree'
import OrgDrawers from './OrgDrawers'

export default function OrganisationClient({
  myCompanyId,
  myCompanyName,
  myCompanyType = 'client',
  isPlatformAdmin,
  isSuperAdmin = false,
  viewerRole = null,
  viewerId = '',
}: {
  myCompanyId: string
  myCompanyName: string
  myCompanyType?: 'client' | 'stakeholder'
  isPlatformAdmin: boolean
  isSuperAdmin?: boolean
  viewerRole?: Role | null
  viewerId?: string
}) {
  const m = useOrganisation({
    myCompanyId,
    myCompanyName,
    myCompanyType,
    isPlatformAdmin,
    isSuperAdmin,
    viewerRole,
    viewerId,
  })
  const {} = m
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <OrgTop m={m} />
      <OrgTree m={m} />
      <OrgDrawers m={m} />
    </div>
  )
}
