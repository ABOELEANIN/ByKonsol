'use client'
import { Drawer } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import type { Company } from '../lib/companies'
import { OrgDetailsCard } from './OrgDetailsCard'
import { OrgDetailsRows } from './OrgDetailsRows'
import { useOrgDetails } from './useOrgDetails'

/** EDIT DETAILS: everything about one organization, a Portal Customer, an External Organization or one of the general directory. */
export function OrgDetailsDrawer({
  company,
  flash,
  onChanged,
  onClose,
}: {
  company: Company
  flash: (text: string, ok?: boolean) => void
  onChanged: () => void
  onClose: () => void
}) {
  const m = useOrgDetails(company.id, flash, onChanged)
  const d = m.detail
  return (
    <Drawer open onClose={onClose} kicker="EDIT DETAILS" title={company.name}>
      {!d ? (
        <Waiting why={m.why} again={m.load} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <NoAnswer why={m.why} again={m.load} />
          <OrgDetailsCard m={m} d={d} />
          <OrgDetailsRows part="identifiers" m={m} d={d} />
          <OrgDetailsRows part="sites" m={m} d={d} />
          <OrgDetailsRows part="contacts" m={m} d={d} />
        </div>
      )}
    </Drawer>
  )
}
