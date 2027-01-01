'use client'
import { PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useBonded, type Tab } from '../hooks/useBonded'
import { Counts } from './Counts'
import { GoodsTab } from './GoodsTab'
import { Warehouses } from './Warehouses'

const TABS: [Tab, string][] = [
  ['GOODS', 'GOODS'],
  ['WAREHOUSES', 'WAREHOUSES'],
  ['COUNTS', 'COUNTS'],
]

/** CUSTOMS BONDED WAREHOUSES: goods that wait under customs control, where they lie, and what a count found */
export function BondedClient() {
  const { flash, node } = useToast()
  const m = useBonded(flash)
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MYCUSTOMS"
        title="CUSTOMS BONDED WAREHOUSES"
        sub="Goods that wait in a public or private customs warehouse: where they are, how long they may stay, and what a count found."
      />
      {m.home ? (
        <>
          <NoAnswer why={m.why} again={m.load} />
          <Tabs tabs={TABS} at={m.tab} go={m.setTab} />
          {m.tab === 'GOODS' && <GoodsTab m={m} h={m.home} />}
          {m.tab === 'WAREHOUSES' && <Warehouses m={m} h={m.home} />}
          {m.tab === 'COUNTS' && <Counts m={m} h={m.home} />}
        </>
      ) : (
        <Waiting why={m.why} again={m.load} />
      )}
      {node}
    </div>
  )
}
