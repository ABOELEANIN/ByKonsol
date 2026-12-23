'use client'
import PeopleDrawers from './PeopleDrawers'
import PeopleList from './PeopleList'
import PeopleTree from './PeopleTree'
import { useCompanyPeople, type CompanyPeopleProps } from './useCompanyPeople'

export default function CompanyPeople(props: CompanyPeopleProps) {
  const m = useCompanyPeople(props)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <PeopleList m={m} />
      <PeopleTree m={m} />
      <PeopleDrawers a={m} />
      {m.node}
    </div>
  )
}
