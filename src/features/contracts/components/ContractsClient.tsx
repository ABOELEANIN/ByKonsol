'use client'
import { Btn, C, Empty, PageHeader, Panel, useToast } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { useContracts } from '../hooks/useContracts'
import { newContract } from '../lib/contract'
import { ContractDrawer } from './ContractDrawer'
import { ContractsTable } from './ContractsTable'

/** CONTRACTS & TARIFFS: free days and prices per day of demurrage and storage */
export function ContractsClient({ tenantId, isAdmin }: { tenantId: string; isAdmin: boolean }) {
  const { flash, node } = useToast()
  const m = useContracts(flash)
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MY ORGANIZATION DATA"
        title="CONTRACTS & TARIFFS"
        sub="Free days and prices per day of demurrage and storage. My MAP works out the cost of a shipment from the contract chosen on its page."
        right={<Btn onClick={() => m.setForm(newContract())}>+ NEW CONTRACT</Btn>}
      />
      <NoAnswer why={m.why} again={m.load} />
      <Panel>
        {!m.list && !m.why && <Empty>Loading…</Empty>}
        {m.list?.length === 0 && <Empty>No contracts yet. Add the first one with + NEW CONTRACT.</Empty>}
        {!!m.list?.length && <ContractsTable m={m} tenantId={tenantId} />}
      </Panel>
      <div style={{ color: C.faint, fontSize: 12, marginTop: 10 }}>
        A price typed on the shipment wins over its contract. Without a price My MAP shows days only.
      </div>
      <ContractDrawer m={m} isAdmin={isAdmin} />
      {node}
    </div>
  )
}
