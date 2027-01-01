'use client'
import dynamic from 'next/dynamic'
import Link from '@/shared/lib/nav'
import { useSearchParams } from 'next/navigation'
import { Btn, C, Empty, Field, Input, PageHeader, Td, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Card, Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import { type Shown, useReport } from '../hooks/useReport'
import { type Cell, fileOf, GROUPS, paperOf, type Report, reportOf, shown } from '../lib/reports'

// the two buttons come with the first report: the list of reports does not need them
const ReportFiles = dynamic(() => import('@/features/documents/print').then(m => m.ReportFiles))

const link = { color: C.blue, background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer' }

/** The twenty-two reports in four groups; a report that stands on another page opens that page */
function List({ m }: { m: Shown }) {
  return (
    <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))' }}>
      {GROUPS.map(g => (
        <Card key={g.name} title={g.name}>
          <ul style={{ listStyle: 'none', margin: 0, padding: '10px 16px', display: 'grid', gap: 10 }}>
            {g.reports.map(r => (
              <li key={r.code}>
                {r.page ? (
                  <Link href={r.page} style={{ color: C.blue }}>
                    {r.name}
                  </Link>
                ) : (
                  <button type="button" style={{ ...link, textAlign: 'start' }} onClick={() => m.open(r.code)}>
                    {r.name}
                  </button>
                )}
                {r.page && <div style={{ color: C.faint, fontSize: 12 }}>On its own page</div>}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  )
}

function Rows({ r, rows }: { r: Report; rows: Cell[][] }) {
  const cols = r.cols ?? []
  return (
    <Table list={`customs-report-${r.code.toLowerCase()}`} ownFile heads={cols.map(c => c.head)}>
      {rows.map(row => (
        <tr key={row.join('|')}>
          {cols.map((c, i) => {
            const v = shown(row[i] ?? null, c)
            return (
              <Td
                key={c.head}
                style={c.kind === 'NUM' || c.kind === 'MONEY' ? num : c.kind === 'DAY' ? nowrap : undefined}
              >
                {c.kind === 'WORD' && v ? <Word>{v}</Word> : <Value>{v ?? '—'}</Value>}
              </Td>
            )
          })}
        </tr>
      ))}
    </Table>
  )
}

function Period({ m }: { m: Shown }) {
  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
      <Field label="FIRST DAY">
        <Input type="date" value={m.from} max={m.to} onChange={e => m.setFrom(e.target.value)} />
      </Field>
      <Field label="LAST DAY">
        <Input type="date" value={m.to} min={m.from} onChange={e => m.setTo(e.target.value)} />
      </Field>
    </div>
  )
}

function One({ m, r, flash }: { m: Shown; r: Report; flash: (msg: string, ok?: boolean) => void }) {
  const { answer } = m
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'end', flexWrap: 'wrap' }}>
        <Btn variant="ghost" onClick={() => m.open('')}>
          ALL CUSTOMS REPORTS
        </Btn>
        {r.period && <Period m={m} />}
        {!!answer?.rows.length && (
          <ReportFiles title={r.name} parts={paperOf(r, answer.rows)} file={fileOf(r)} flash={flash} />
        )}
      </div>
      {!answer ? (
        <Waiting why={m.why} again={m.load} />
      ) : (
        <>
          <NoAnswer why={m.why} again={m.load} />
          {r.note && <Hint>{r.note}</Hint>}
          <Card title={r.name}>
            {answer.rows.length ? <Rows r={r} rows={answer.rows} /> : <Empty>Nothing to report.</Empty>}
          </Card>
          {answer.more && <Hint>Only the first 2,000 lines are shown. Choose a shorter period.</Hint>}
        </>
      )}
    </div>
  )
}

/** CUSTOMS REPORTS: twenty-two reports, each on the screen, as PDF and as Excel */
export function CustomsReports() {
  const { flash, node } = useToast()
  const m = useReport(useSearchParams().get('report') ?? '')
  const r = reportOf(m.code)
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="REPORTS"
        title="CUSTOMS REPORTS"
        sub="Every report reads the records of the app at this moment. Nothing is typed here."
      />
      {r?.cols ? <One m={m} r={r} flash={flash} /> : <List m={m} />}
      {node}
    </div>
  )
}
