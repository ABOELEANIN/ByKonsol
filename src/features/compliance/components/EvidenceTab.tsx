import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocale, useT } from '@/infra/i18n/client'
import { csvBlob, csvOf } from '@/shared/lib/csv'
import { saveBlob } from '@/shared/lib/download'
import { Btn, C, Empty, Input } from '@/shared/ui/kit'
import { Card, Hint, Value } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useCompliance'
import { fits, flatRows, GATE, NO_FILTER, type Defect, type FullRun, type Result } from '../lib/evidence'
import { Filters, moment, pad, State } from './parts'
import { TestBlock } from './TestBlock'

type Shown = { m: Loaded; run: FullRun; results: Result[] }
const PAPER = `.byk-evidence{display:none}@media print{@page{size:A4;margin:14mm}body>*:not(.byk-evidence){display:none!important}.byk-evidence{display:block;color:#000;background:#fff;font-size:11px}.byk-evidence *{color:#000!important}}`

/** The same blocks on paper or as a PDF; nothing else of the page is printed */
function Paper({
  run,
  results,
  defects,
  done,
}: {
  run: FullRun
  results: Result[]
  defects: Defect[]
  done: () => void
}) {
  useEffect(() => {
    window.print()
    done()
  }, [done])
  return createPortal(
    <div className="byk-evidence">
      <style>{PAPER}</style>
      <h1 style={{ fontSize: 18 }}>COMPLIANCE TESTS</h1>
      <p translate="no">
        {`${run.run_no} · ${moment(run.asked_at)} · ${run.asked_name} · ${run.versions.kit ?? ''} · ${run.versions.rules ?? ''}`}
      </p>
      {results.map(r => (
        <TestBlock key={r.test_id} run={run} result={r} defects={defects} paper />
      ))}
    </div>,
    document.body,
  )
}

function Files({ m, run, results }: Shown) {
  const [paper, setPaper] = useState(false)
  const locale = useLocale()
  const t = useT()
  const name = `compliance-run-${run.run_no}`
  const { defects } = m.home
  // the history says who took a file; without that line there is no file
  const save = async (format: string, make: () => Blob | Promise<Blob>) => {
    const { error } = await m.exported(run.id, format)
    if (error) return m.flash(error.message, false)
    saveBlob(await make(), `${name}.${format.toLowerCase()}`)
  }
  const excel = async () => {
    const { evidenceFile } = await import('../lib/evidenceFile')
    return evidenceFile(run, results, defects, { say: t, rtl: locale === 'ar' })
  }
  const json = () => new Blob([JSON.stringify({ ...run, results, defects }, null, 1)], { type: 'application/json' })
  const print = async () => {
    const { error } = await m.exported(run.id, 'PRINT')
    if (error) m.flash(error.message, false)
    else setPaper(true)
  }
  return (
    <>
      <Btn small onClick={() => save('XLSX', excel)}>
        EXCEL
      </Btn>
      <Btn small variant="ghost" onClick={() => save('CSV', () => csvBlob(csvOf(flatRows(run, results))))}>
        CSV
      </Btn>
      <Btn small variant="ghost" onClick={() => save('JSON', json)}>
        JSON
      </Btn>
      <Btn small variant="ghost" onClick={print}>
        PRINT OR PDF
      </Btn>
      {paper && <Paper {...{ run, results, defects }} done={() => setPaper(false)} />}
    </>
  )
}

/** Accept or reject, by somebody who did not ask for the run */
function Review({ m, run }: { m: Loaded; run: FullRun }) {
  const [note, setNote] = useState('')
  if (run.review)
    return (
      <div style={pad}>
        <State>{run.review}</State>{' '}
        <Value>{`${run.reviewed_name ?? ''} · ${moment(run.reviewed_at)} · ${run.review_note ?? ''}`}</Value>
      </div>
    )
  if (run.status !== 'DONE' || !m.home.may.review) return null
  if (run.mine)
    return (
      <div style={pad}>
        <Hint>You asked for this run, so another person reviews it.</Hint>
      </div>
    )
  const off = m.busy || !note.trim()
  return (
    <div style={{ ...pad, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <Input
        aria-label="What you checked"
        placeholder="What you checked"
        value={note}
        maxLength={2000}
        onChange={e => setNote(e.target.value)}
        style={{ maxWidth: 420 }}
      />
      <Btn color={C.green} disabled={off} onClick={() => m.review(run.id, true, note)}>
        ACCEPT
      </Btn>
      <Btn color={C.red} variant="ghost" disabled={off} onClick={() => m.review(run.id, false, note)}>
        REJECT
      </Btn>
    </div>
  )
}

/** Whether a version may go out after this run, and why not */
function GateLine({ run }: { run: FullRun }) {
  if (!run.gate) return null
  const { open, why } = run.gate
  return (
    <div style={{ ...pad, color: open ? C.green : C.red, fontSize: 13 }}>
      <strong>{open ? 'RELEASE GATE OPEN' : 'RELEASE GATE CLOSED'}</strong>
      {why.map(w => (
        <div key={w.code}>
          <span>{GATE[w.code]}</span>
          {w.count != null && <Value>: {w.count}</Value>}
        </div>
      ))}
      {!!run.self_test?.length && (
        <div style={{ color: C.faint, fontSize: 12 }}>
          <span>Check of the report with planted mistakes</span>
          <Value>
            : {run.self_test.filter(p => p.ok).length} / {run.self_test.length}
          </Value>
        </div>
      )}
    </div>
  )
}

/** One run with the evidence under each test, failed ones first */
export function EvidenceTab({ m }: { m: Loaded }) {
  const [filter, setFilter] = useState({ ...NO_FILTER, words: m.only })
  const { run } = m
  if (!run) return <Empty>Choose a run on the tab RUNS, or a test on the tab TESTS.</Empty>
  const results = run.results.filter(r => fits(filter)({ test: r.test, status: r.status, at: r.at }))
  return (
    <>
      <Card
        title={`RUN ${run.run_no}`}
        right={
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <State>{run.status}</State>
            <Files m={m} run={run} results={results} />
          </div>
        }
      >
        <GateLine run={run} />
        <Review m={m} run={run} />
        <Filters tests={run.results.map(r => r.test)} value={filter} set={setFilter} />
        <div style={{ ...pad, paddingTop: 0 }}>
          <Hint>Steps, figures and messages are shown as they were recorded.</Hint>
        </div>
      </Card>
      {results.map(r => (
        <TestBlock key={r.test_id} run={run} result={r} defects={m.home.defects} open={results.length === 1} />
      ))}
    </>
  )
}
