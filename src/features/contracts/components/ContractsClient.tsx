'use client'
import Link from 'next/link'
import { Btn, C, Empty, PageHeader, Panel, useToast } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { useContracts } from '../hooks/useContracts'
import { newContract } from '../lib/contract'
import { ContractDrawer } from './ContractDrawer'
import { ContractsTable } from './ContractsTable'

const CONTRACTS = {
  title: 'CONTRACTS',
  sub: 'What was agreed with service providers. Demurrage and storage are entered here, all other prices in LANDED COST under PRICES OF CONTRACTS.',
  add: '+ NEW CONTRACT',
  empty: 'No contracts yet. Add the first one with + NEW CONTRACT.',
  other: { href: '/tariffs', label: 'OPEN TARIFFS' },
}
const TARIFFS: typeof CONTRACTS = {
  title: 'TARIFFS',
  sub: 'What authorities, ports, terminals and carriers charge everybody. Demurrage and storage are entered here, all other prices in LANDED COST under PRICES OF CONTRACTS.',
  add: '+ NEW TARIFF',
  empty: 'No tariffs yet. Add the first one with + NEW TARIFF.',
  other: { href: '/contracts', label: 'OPEN CONTRACTS' },
}

type Props = { tenantId: string; isAdmin: boolean; tariffs?: boolean }

/** CONTRACTS, or TARIFFS: the prices of every service, and the free days of demurrage and storage */
export function ContractsClient({ tenantId, isAdmin, tariffs = false }: Props) {
  const { flash, node } = useToast()
  const m = useContracts(flash, tariffs)
  const t = tariffs ? TARIFFS : CONTRACTS
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MY ORGANIZATION DATA"
        title={t.title}
        sub={t.sub}
        right={<Btn onClick={() => m.setForm(newContract(tariffs))}>{t.add}</Btn>}
      />
      <NoAnswer why={m.why} again={m.load} />
      <Panel>
        {!m.list && !m.why && <Empty>Loading…</Empty>}
        {m.list?.length === 0 && <Empty>{t.empty}</Empty>}
        {!!m.list?.length && <ContractsTable m={m} tenantId={tenantId} />}
      </Panel>
      <div style={{ color: C.faint, fontSize: 12, marginTop: 10 }}>
        A price typed on the shipment wins over its contract or tariff. Without a price My MAP shows days only.
      </div>
      <Link href={t.other.href} style={{ display: 'inline-block', color: C.blue, fontSize: 12, marginTop: 10 }}>
        {t.other.label}
      </Link>
      <ContractDrawer m={m} isAdmin={isAdmin} />
      {node}
    </div>
  )
}
