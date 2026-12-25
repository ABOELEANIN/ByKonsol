import { useEffect, useState } from 'react'
import { printReport } from '@/features/documents/print'
import { PAPER_KINDS } from '@/features/industrial/parts'
import { recordOf } from '@/shared/lib/answers'
import { saveBlob } from '@/shared/lib/download'
import { Btn, Empty, errMsg } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { PaperList } from '@/shared/ui/PaperList'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, Value } from '@/shared/ui/register'
import * as data from '../data/yearly'
import type { Loaded } from '../hooks/useYearly'
import { reportFile } from '../lib/file'
import { REPORT_TITLE, reportParts } from '../lib/report'
import type { Report, ReportHead, Year } from '../lib/yearly'
import { Lines } from './Lines'
import { YearChoice } from './parts'
import { Workflow } from './Workflow'

type At = { m: Loaded; y: Year }

/** One prepared version. Asked again when another one is chosen or something of the year changed. */
function useReport({ m, y }: At, id: string) {
  const [got, setGot] = useState<{ id: string; report?: Report | null; why: string }>({ id: '', why: '' })
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    let late = false
    void data.yearlyReport(m.db, id).then(({ data: d, error }) => {
      if (!late) setGot(error ? { id, why: errMsg(error) } : { id, why: '', report: recordOf<Report>(d) })
    })
    return () => {
      late = true
    }
  }, [m.db, id, y, turn])
  return { report: got.id === id ? got.report : undefined, why: got.why, again: () => setTurn(t => t + 1) }
}

function Files({ m, y, report }: At & { report: Report }) {
  const parts = reportParts(report, y)
  const print = (language: 'ar' | 'en') => void printReport({ title: REPORT_TITLE, parts, language }, m.flash)
  const file = async (language: 'ar' | 'en') =>
    saveBlob(await reportFile(REPORT_TITLE, parts, language), `customs-${y.code}-v${report.version}-${language}.xlsx`)
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <Btn small onClick={() => print('ar')}>
        PDF IN ARABIC
      </Btn>
      <Btn small onClick={() => print('en')}>
        PDF IN ENGLISH
      </Btn>
      <Btn small variant="ghost" onClick={() => void file('ar')}>
        EXCEL IN ARABIC
      </Btn>
      <Btn small variant="ghost" onClick={() => void file('en')}>
        EXCEL IN ENGLISH
      </Btn>
    </div>
  )
}

function Version({ m, y, head }: At & { head: ReportHead }) {
  const r = useReport({ m, y }, head.id)
  if (!r.report) return <Waiting why={r.why} again={r.again} />
  return (
    <>
      <div style={{ padding: '0 16px 12px' }}>
        <Files m={m} y={y} report={r.report} />
      </div>
      {r.report.lines.length ? <Lines lines={r.report.lines} /> : <Empty>No production in these days.</Empty>}
      <div style={{ padding: 16 }}>
        <PaperList
          papers={head.papers}
          kinds={PAPER_KINDS}
          work={m.papers('YEARLY_REPORT', head.id)}
          label="Paper of this report"
          empty="No papers yet."
        />
      </div>
    </>
  )
}

function Versions({ m, y }: At) {
  const [chosen, choose] = useState('')
  const head = y.reports.find(r => r.id === chosen) ?? y.reports[0]
  if (!head) return <Empty>No report was prepared for this year yet.</Empty>
  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '0 16px 12px' }}>
        {y.reports.map(r => (
          <Btn key={r.id} small variant={r.id === head.id ? 'solid' : 'ghost'} onClick={() => choose(r.id)}>
            <Value>{`v${r.version} · ${r.day}`}</Value>
          </Btn>
        ))}
      </div>
      {head.note && (
        <p style={{ padding: '0 16px', margin: '0 0 12px' }}>
          <Value>{head.note}</Value>
        </p>
      )}
      <Version m={m} y={y} head={head} />
    </>
  )
}

function Prepare({ m, y }: At) {
  if (y.status === 'CLOSED')
    return <ReasonButton busy={m.busy} label="REOPEN THE YEAR" run={note => m.close(y.id, false, note)} />
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {y.reports.length ? (
        <Btn small variant="ghost" onClick={() => m.version.open({ id: y.id })}>
          PREPARE A NEW VERSION
        </Btn>
      ) : (
        <Btn small disabled={m.busy} onClick={() => void m.make(y.id)}>
          PREPARE THE REPORT
        </Btn>
      )}
      <Btn small variant="ghost" disabled={m.busy} onClick={() => void m.close(y.id, true)}>
        CLOSE THE YEAR
      </Btn>
    </div>
  )
}

/** The report of a year to customs: its versions, its files in Arabic and English, and the way to its closing */
export function ReportTab({ m }: { m: Loaded }) {
  const y = m.at
  if (!y) return <Empty>No fiscal years yet.</Empty>
  return (
    <>
      <Card title="YEARLY REPORT TO CUSTOMS" right={<Prepare m={m} y={y} />}>
        <YearChoice m={m} />
        <div style={{ padding: '0 16px 12px' }}>
          <Hint>
            A prepared report stays as it is. When something changes, a new version is prepared and the old one is kept.
            Its duty amounts are proposals until customs has assessed them.
          </Hint>
        </div>
        <Versions key={y.id} m={m} y={y} />
      </Card>
      <div style={{ height: 14 }} />
      <Workflow m={m} y={y} />
    </>
  )
}
