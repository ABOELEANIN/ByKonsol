'use client'
import { Role } from './CompanyPeopleParts'
import { useCompanyPeople } from './useCompanyPeople'
import PeopleList from './PeopleList'
import PeopleTree from './PeopleTree'
import PeopleDrawers from './PeopleDrawers'

export default function CompanyPeople({
  companyId,
  companyType,
  viewerRole,
  viewerId,
  ownCompany = false,
}: {
  companyId: string
  companyType: 'client' | 'stakeholder'
  viewerRole: Role | null
  viewerId: string
  /** true when the viewer manages this company (their own). Another company's people are only managed by that company or a Portal Admin. */
  ownCompany?: boolean
}) {
  const m = useCompanyPeople({ companyId, companyType, viewerRole, viewerId, ownCompany })
  const { node } = m
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <PeopleList m={m} />
      <PeopleTree m={m} />
      <PeopleDrawers m={m} />
      {node}
    </div>
  )
}
