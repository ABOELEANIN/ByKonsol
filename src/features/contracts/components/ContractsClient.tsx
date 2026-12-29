'use client'
import { Btn, C, Empty, PageHeader, Panel, useToast } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { useContracts } from '../hooks/useContracts'
import { newContract } from '../lib/contract'
import { ContractDrawer } from './ContractDrawer'
import { ContractsTable } from './ContractsTable'

/** CONTRACTS & TARIFFS: the prices of every service, and the free days of demurrage and storage */
export function ContractsClient({ tenantId, isAdmin }: { tenantId: string; isAdmin: boolean }) {
  const { flash, node } = useToast()
  const m = useContracts(flash)
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MY ORGANIZATION DATA"
        title="CONTRACTS & TARIFFS"
        sub="What each service costs, by contract or by tariff. Demurrage and storage are entered here, all other prices in LANDED COST under PRICES OF CONTRACTS."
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
