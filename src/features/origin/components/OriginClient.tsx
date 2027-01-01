'use client'
import { PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useOrigin, type Tab } from '../hooks/useOrigin'
import { AgreementRules } from './AgreementRules'
import { Compare } from './Compare'
import { Lots } from './Lots'
import { Proofs, StepWindow } from './Proofs'
import { ProofQuestions } from './ProofQuestions'
import { ProofWindow } from './ProofWindow'

const TABS: [Tab, string][] = [
  ['PROOFS', 'PROOFS'],
  ['COMPARE', 'COMPARE AGREEMENTS'],
  ['RULES', 'AGREEMENT RULES'],
  ['LOTS', 'RECEIVED GOODS'],
]

/** PROOF OF ORIGIN: the papers on the origin of goods, and one product under every agreement */
export function OriginClient() {
  const { flash, node } = useToast()
  const m = useOrigin(flash)
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MYCOMPLIANCE"
        title="PROOF OF ORIGIN"
        sub="Certificates and declarations of origin, and which trade agreements a product meets."
      />
      {!m.home ? (
        <Waiting why={m.why} again={m.load} />
      ) : (
        <>
          <NoAnswer why={m.why} again={m.load} />
          <Tabs tabs={TABS} at={m.tab} go={m.setTab} />
          {m.tab === 'PROOFS' && <Proofs m={m} home={m.home} />}
          {m.tab === 'COMPARE' && <Compare m={m} home={m.home} />}
          {m.tab === 'RULES' && <AgreementRules flash={flash} />}
          {m.tab === 'LOTS' && <Lots home={m.home} />}
          <ProofWindow m={m} home={m.home} />
          <StepWindow m={m} />
          <ProofQuestions m={m} />
        </>
      )}
      {node}
    </div>
  )
}
