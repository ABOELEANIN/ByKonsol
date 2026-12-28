'use client'
import { useState } from 'react'
import dynamic from 'next/dynamic'
import { Btn, C, Panel, exo, mono, orb } from '@/shared/ui/kit'
import { directoryLabel } from '@/shared/lib/orgType'
import type { Company, Manager } from '../lib/companies'
import { OrgTypeEditor } from './OrgTypes'

// read when it is opened
const OrgDetailsDrawer = dynamic(() => import('./OrgDetailsDrawer').then(m => m.OrgDetailsDrawer), { ssr: false })

function ManagerOf({ lm }: { lm: Manager | null }) {
  return (
    <div style={{ textAlign: 'end' }}>
      <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.03em' }}>LOGISTICS MANAGER</div>
      <div style={{ fontFamily: exo, fontSize: 14, color: lm ? C.green : C.amber, fontWeight: 600 }}>
        {lm ? lm.name : 'Not assigned'}
      </div>
      {lm?.pending && <div style={{ fontFamily: mono, fontSize: 12, color: C.amber }}>AWAITING LOGIN</div>}
    </div>
  )
}

/** The open organization: its name, type and manager, and the step to a Portal Customer. */
export function CompanyHead({
  company,
  lm,
  flash,
  onUpgrade,
  onChanged,
}: {
  company: Company
  lm: Manager | null
  flash: (text: string, ok?: boolean) => void
  /** the guided window: the upgrade of an external organization, or the rest of the set-up of a customer */
  onUpgrade: () => void
  onChanged: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [rev, setRev] = useState(0) // the type may be changed in the details too
  return (
    <Panel>
      <div
        className="byk-org-line"
        style={{ padding: '16px 20px', display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap' }}
      >
        <div style={{ flex: '1 1 200px' }}>
          <div style={{ fontFamily: orb, fontWeight: 700, fontSize: 16, color: C.text }}>
            {company.name.toUpperCase()}
          </div>
          <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, marginTop: 4, letterSpacing: '0.03em' }}>
            TAX ID {company.tax_id || '—'} · {company.country_code || '—'} · {directoryLabel(company.company_type)}
          </div>
        </div>
        {/* In the same row as the name: a second row would be folded away behind EXPAND */}
        <OrgTypeEditor key={rev} companyId={company.id} flash={flash} />
        <Btn small onClick={() => setEditing(true)}>
          EDIT DETAILS
        </Btn>
        {company.company_type === 'stakeholder' && (
          <Btn small color={C.green} onClick={onUpgrade}>
            UPGRADE TO PORTAL CUSTOMER
          </Btn>
        )}
        {company.company_type === 'customer' && !lm && (
          <Btn small color={C.green} onClick={onUpgrade}>
            CONTINUE SETUP
          </Btn>
        )}
        {company.company_type === 'customer' && <ManagerOf lm={lm} />}
        {editing && (
          <OrgDetailsDrawer
            company={company}
            flash={flash}
            onChanged={onChanged}
            onClose={() => {
              setEditing(false)
              setRev(r => r + 1)
            }}
          />
        )}
      </div>
    </Panel>
  )
}
