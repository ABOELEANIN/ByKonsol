'use client'
import { useState } from 'react'
import { ReportFiles } from '@/features/documents/print'
import { C, Empty, PageHeader, Td, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Card, nowrap, num, Table, Tabs, Value, Word } from '@/shared/ui/register'
import { levelOf } from '@/features/claims/parts'
import { qty } from '@/features/industrial/parts'
import { useTower } from '../hooks/useTower'
import { dayKind, MISSING, report, REPORT_TITLE, type Home } from '../lib/tower'
import { Areas } from './Areas'
import { KeyFigures } from './KeyFigures'
import { Ports } from './Ports'

function LastDays({ home }: { home: Home }) {
  if (!home.days.length) return <Empty>No last days recorded.</Empty>
  return (
    <Card title="LAST DAYS">
      <Table list="last-days" heads={['DAY', 'KIND', 'REFERENCE', 'DAYS LEFT', 'PERIOD']}>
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
            <Td>
              <Word>{levelOf(d.days_left)}</Word>
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

function WithoutApproval({ home }: { home: Home }) {
  if (!home.missing.length) return <Empty>Every import and every order of the last 12 months has its approval.</Empty>
  return (
    <Card title="WITHOUT APPROVAL">
      <Table list="without-approval" heads={['DAY', 'KIND', 'REFERENCE', 'GOODS', 'QUANTITY']}>
        {home.missing.map(x => (
          <tr key={`${x.kind}${x.what}`}>
            <Td style={nowrap}>
              <Value>{x.day}</Value>
            </Td>
            <Td style={{ color: C.text }}>
              <Word>{MISSING[x.kind]}</Word>
            </Td>
            <Td>
              <Value>{x.what}</Value>
            </Td>
            <Td>
              <Value>{x.item_code}</Value>
            </Td>
            <Td style={num}>
              <Value>{`${qty(x.qty)} ${x.uom ?? ''}`}</Value>
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

type Tab = 'FIGURES' | 'AREAS' | 'PORTS' | 'MISSING' | 'DAYS'
const TABS: [Tab, string][] = [
  ['FIGURES', 'KEY FIGURES'],
  ['AREAS', 'OPEN AMOUNTS'],
  ['PORTS', 'PORTS'],
  ['MISSING', 'WITHOUT APPROVAL'],
  ['DAYS', 'LAST DAYS'],
]
const PAGES = { FIGURES: KeyFigures, AREAS: Areas, PORTS: Ports, MISSING: WithoutApproval, DAYS: LastDays }

/** CONTROL TOWER: everything that is open at customs on one page, each amount by its own kind */
export function TowerClient() {
  const { flash, node } = useToast()
  const { home, why, load } = useTower()
  const [tab, setTab] = useState<Tab>('FIGURES')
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
