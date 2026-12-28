'use client'
import { useState } from 'react'
import dynamic from 'next/dynamic'
import { UpgradeRequests } from '@/features/access'
import { Btn, C, Empty, PageHeader, Panel, useToast } from '@/shared/ui/kit'
import { askedFor } from '../lib/companies'
import type { Role } from '../lib/people'
import CompanyDepartments from './CompanyDepartments'
import { CompanyHead } from './CompanyHead'
import { CompanyList } from './CompanyList'
import CompanyPeople from './CompanyPeople'
import { useCompanies } from './useCompanies'
import { useMakePortal } from './useMakePortal'

// these are read after the page is there
const NewRegistrations = dynamic(() => import('@/features/signup').then(m => m.NewRegistrations), { ssr: false })
const CompanyNew = dynamic(() => import('./CompanyNew').then(m => m.CompanyNew), { ssr: false })
const GuidedUpgrade = dynamic(() => import('./GuidedUpgrade').then(m => m.GuidedUpgrade), { ssr: false })

export default function CompaniesClient({ viewerId, viewerRole }: { viewerId: string; viewerRole: Role | null }) {
  const { flash, node } = useToast()
  const m = useCompanies()
  const [creating, setCreating] = useState(false)
  const [peopleRev, setPeopleRev] = useState(0)
  const changed = async (id: string) => {
    setPeopleRev(r => r + 1)
    await m.load()
    m.setSelected(id)
  }
  const portal = useMakePortal({ flash, onChanged: changed })
  const count = (type: string) => m.companies.filter(c => c.company_type === type).length
  const { open } = m

  return (
    <div style={{ padding: '24px 32px' }}>
      <PageHeader
        kicker="PLATFORM"
        title="ORGANIZATIONS"
        sub={
          m.asked ? `${count('customer')} PORTAL CUSTOMERS · ${count('stakeholder')} EXTERNAL ORGANIZATIONS` : undefined
        }
        right={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Btn variant="ghost" color={C.indigo} onClick={() => portal.start()}>
              FROM AN EXTERNAL ORGANIZATION
            </Btn>
            <Btn onClick={() => setCreating(true)}>+ NEW ORGANIZATION</Btn>
          </div>
        }
      />
      {viewerRole === 'super_admin' && <NewRegistrations onChanged={() => m.load()} />}
      <UpgradeRequests rev={peopleRev} onApprove={r => portal.start(askedFor(r))} />

      <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 16, alignItems: 'start' }}>
        <CompanyList m={m} />
        {!open ? (
          <Panel>
            <Empty>SELECT AN ORGANIZATION TO MANAGE ITS DEPARTMENTS, PEOPLE AND LOGINS</Empty>
          </Panel>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <CompanyHead
              company={open}
              lm={m.lmOf(open.id)}
              flash={flash}
              onUpgrade={() => portal.start(open)}
              onChanged={() => m.load()}
            />
            {open.company_type && (
              <>
                <CompanyDepartments
                  key={'d' + open.id}
                  companyId={open.id}
                  companyName={open.name}
                  isSuperAdmin={viewerRole === 'super_admin'}
                  onChanged={() => {
                    m.load()
                    setPeopleRev(r => r + 1)
                  }}
                />
                <CompanyPeople
                  key={'p' + open.id}
                  rev={peopleRev}
                  companyId={open.id}
                  companyType={open.company_type}
                  viewerRole={viewerRole}
                  viewerId={viewerId}
                />
              </>
            )}
          </div>
        )}
      </div>

      <CompanyNew
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={() => {
          setCreating(false)
          m.load()
        }}
        flash={flash}
      />
      <GuidedUpgrade m={portal} viewerId={viewerId} viewerRole={viewerRole} />
      {node}
    </div>
  )
}
