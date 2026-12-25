'use client'
import { useMemo } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Json } from '@/infra/supabase/database.types'
import { SheetUpload } from '@/shared/ui/SheetUpload'
import { externalOrganizationsImport } from '../../data/partners'
import { partnerCols, partnerRecords } from '../../lib/partnerSheet'
import { ROLE_LABEL, type RoleType } from '../partnersShared'

type Props = {
  tenant: string
  company: string
  roleTypes: RoleType[]
  types: { code: string; name: string }[]
  onClose: () => void
  onDone: () => void
}
/** External organizations from a filled form */
export function PartnerUpload({ tenant, company, roleTypes, types, onClose, onDone }: Props) {
  const supabase = useMemo(() => createClient(), [])
  const roles = roleTypes.map(r => ({ code: r.code, name: ROLE_LABEL[r.code] || r.name }))
  return (
    <SheetUpload
      title="Upload external organizations"
      kicker={company.toUpperCase()}
      form="External Organizations"
      cols={partnerCols(roles, types)}
      records={partnerRecords}
      send={rows => externalOrganizationsImport(supabase, { p_tenant: tenant, p_rows: rows as Json })}
      batch={50}
      note="One that is there already is found by its code, or by its tax ID and country, and is updated: an empty cell leaves what is there."
      onClose={onClose}
      onDone={onDone}
    />
  )
}
