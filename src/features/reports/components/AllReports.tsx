'use client'
import { useState } from 'react'
import Link from '@/shared/lib/nav'
import { C, PageHeader, Select, Td } from '@/shared/ui/kit'
import { Card, Hint, Table, Value, Word } from '@/shared/ui/register'
import { FILES, OWNERS, REPORTS, RULES, type Owner, type ReportEntry } from '../lib/reportIndex'

const faint = { color: C.faint, fontSize: 12 }

function Row({ r }: { r: ReportEntry }) {
  return (
    <tr>
      <Td>
        <Value>{r.nr}</Value>
      </Td>
      <Td>
        <Link href={r.page} style={{ color: C.blue }}>
          {r.name}
        </Link>
        <div style={faint}>{r.tab}</div>
      </Td>
      <Td>
        <Word>{RULES[r.rule]}</Word>
        <div style={faint}>
          <Value>{`public.${r.reads}`}</Value>
        </div>
      </Td>
      <Td>
        <Word>{FILES[r.file]}</Word>
      </Td>
      <Td>
        <Word>{OWNERS[r.owner]}</Word>
      </Td>
    </tr>
  )
}

/** ALL REPORTS: every report with its page, the rule it is checked by, its file and who answers for it */
export function AllReports() {
  const [owner, setOwner] = useState('')
  const list = REPORTS.filter(r => !owner || r.owner === owner)
  const owners = (Object.keys(OWNERS) as Owner[]).map(value => ({ value, label: OWNERS[value] }))
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="REPORTS"
        title="ALL REPORTS"
        sub="Every report of the app: where it is, how its numbers are checked, which file it gives and who answers for it."
      />
      <Card
        title="ALL REPORTS"
        right={<Select value={owner} onChange={setOwner} placeholder="Everybody" options={owners} />}
      >
        <div style={{ padding: '10px 14px' }}>
          <Hint>
            A page opens only for people with the right to see it, and only when its module is switched on. Each report
            reads the same records as the page it is on; nothing is copied.
          </Hint>
        </div>
        <Table list="all-reports" heads={['NO.', 'REPORT', 'HOW IT IS CHECKED', 'FILE', 'WHO ANSWERS FOR IT']}>
          {list.map(r => (
            <Row key={r.nr} r={r} />
          ))}
        </Table>
      </Card>
    </div>
  )
}
