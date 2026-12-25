'use client'
import { useState } from 'react'
import { ReportFiles } from '@/features/documents/print'
import { C, Empty, PageHeader, Td, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Card, nowrap, num, Table, Tabs, Value, Word } from '@/shared/ui/register'
import { useTower } from '../hooks/useTower'
import { dayKind, report, REPORT_TITLE, type Home } from '../lib/tower'
import { Areas } from './Areas'
import { Ports } from './Ports'

function LastDays({ home }: { home: Home }) {
  if (!home.days.length) return <Empty>No last days recorded.</Empty>
  return (
    <Card title="LAST DAYS">
      <Table list="last-days" heads={['DAY', 'KIND', 'REFERENCE', 'DAYS LEFT']}>
        {home.days.map(d => (
          <tr key={`${d.kind}${d.what}${d.due}`}>
            <Td style={nowrap}>
              <Value>{d.due}</Value>
            </Td>
            <Td style={{ color: C.text }}>
              <Word>{dayKind(d.kind)}</Word>
            </Td>
            <Td>
              <Value>{d.what}</Value>
            </Td>
            <Td style={{ ...num, color: d.days_left < 0 ? C.red : d.days_left <= 30 ? C.amber : C.sec }}>
              <Value>{d.days_left}</Value>
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

type Tab = 'AREAS' | 'PORTS' | 'DAYS'
const TABS: [Tab, string][] = [
  ['AREAS', 'OPEN AMOUNTS'],
  ['PORTS', 'PORTS'],
  ['DAYS', 'LAST DAYS'],
]
const PAGES = { AREAS: Areas, PORTS: Ports, DAYS: LastDays }

/** CONTROL TOWER: everything that is open at customs on one page, each amount by its own kind */
export function TowerClient() {
  const { flash, node } = useToast()
  const { home, why, load } = useTower()
  const [tab, setTab] = useState<Tab>('AREAS')
  const Page = PAGES[tab]
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="CUSTOMS CONTROL"
        title="CONTROL TOWER"
        sub="What is open at customs, each amount by its own kind and currency. Amounts of different kinds are never added."
      />
      {!home ? (
        <Waiting why={why} again={load} />
      ) : (
        <>
          <NoAnswer why={why} again={load} />
          <div style={{ marginBottom: 14 }}>
            <ReportFiles title={REPORT_TITLE} parts={report(home)} file="control-tower" flash={flash} />
          </div>
          <Tabs tabs={TABS} at={tab} go={setTab} />
          <Page home={home} />
        </>
      )}
      {node}
    </div>
  )
}
