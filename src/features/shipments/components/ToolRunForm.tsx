'use client'
import { errorText } from '@/shared/lib/format'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { momentText } from '@/shared/lib/when'
import { saveToolRun } from '../data/checks'
import { Badge, Btn, C, Field, Input, Panel, Select, TextArea, errMsg, mono, useToast } from '@/shared/ui/kit'
import type { SystemTool } from '@/lib/tools'

type CheckResult = { category: string; rule: string; result: 'PASS' | 'FAIL' | 'NA' | ''; note?: string }
type ToolVal = string | number
/** A saved run of this tool for the shipment (public.tool_runs). */
type ToolRun = {
  data?: Record<string, ToolVal> | null
  checks?: CheckResult[] | null
  ai_summary?: string | null
  verdict?: string | null
  updated_at?: string | null
}
const RES = { PASS: C.green, FAIL: C.red, NA: C.faint, '': C.faint } as Record<string, string>
const area = {
  width: '100%',
  boxSizing: 'border-box' as const,
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: 9,
  fontFamily: mono,
  fontSize: 13,
}

type ToolField = SystemTool['fields'][number]
const YES_NO = [
  { value: 'YES', label: 'Yes' },
  { value: 'NO', label: 'No' },
]
/** The kind of box for a kind of field; anything else is typed as text */
const BOX: Record<string, string> = { NUMBER: 'number', CURRENCY: 'number', DATE: 'date' }
const typed = (type: string, text: string): ToolVal => (type === 'number' && text !== '' ? Number(text) : text)

function Answer({ f, val, put }: { f: ToolField; val: ToolVal; put: (x: ToolVal) => void }) {
  if (f.type === 'LONG_TEXT') return <TextArea rows={6} value={val} onChange={e => put(e.target.value)} style={area} />
  const options = f.type === 'YES_NO' ? YES_NO : (f.options || []).map(o => ({ value: o, label: o }))
  if (f.type === 'YES_NO' || f.type === 'DROPDOWN')
    return <Select value={String(val)} placeholder="Choose…" onChange={put} options={options} />
  const type = BOX[f.type] ?? 'text'
  return <Input type={type} value={val} onChange={e => put(typed(type, e.target.value))} />
}

/** One rule: checked by the person who uses the tool, or as the AI judged it */
type RuleProps = { c: CheckResult; byAi: boolean; change: (part: Partial<CheckResult>) => void }
const Judged = ({ c, change }: Omit<RuleProps, 'byAi'>) => (
  <Select
    value={c.result}
    placeholder="Not checked"
    onChange={r => change({ result: r as CheckResult['result'] })}
    options={[
      { value: 'PASS', label: 'Pass' },
      { value: 'FAIL', label: 'Fail' },
      { value: 'NA', label: 'Not applicable' },
    ]}
  />
)
const Note = ({ c, byAi, change }: RuleProps) => {
  if (!byAi)
    return (
      <Input
        value={c.note || ''}
        placeholder="Note (optional)"
        style={{ marginTop: 6, padding: '6px 10px', fontSize: 13 }}
        onChange={e => change({ note: e.target.value })}
      />
    )
  return c.note ? <div style={{ fontSize: 12, color: C.sec, marginTop: 2 }}>{c.note}</div> : null
}
const Rule = ({ c, byAi, change }: RuleProps) => (
  <div
    style={{
      display: 'grid',
      gridTemplateColumns: '130px 1fr 150px',
      gap: 10,
      alignItems: 'start',
      borderInlineStart: `3px solid ${RES[c.result]}`,
      paddingInlineStart: 10,
    }}
  >
    <span style={{ fontSize: 12, color: C.faint }}>{c.category}</span>
    <div>
      <div style={{ fontSize: 13, color: C.text }}>{c.rule}</div>
      <Note c={c} byAi={byAi} change={change} />
    </div>
    {byAi ? (
      <span style={{ fontSize: 12, color: RES[c.result], textAlign: 'end' }}>{c.result || 'NOT CHECKED'}</span>
    ) : (
      <Judged c={c} change={change} />
    )}
  </div>
)

/** The verdict of a tool that a person fills in */
function verdictOf(checks: CheckResult[]) {
  if (!checks.length) return null
  if (checks.some(c => c.result === 'FAIL')) return 'FAIL'
  return checks.every(c => c.result === 'PASS' || c.result === 'NA') ? 'PASS' : 'REVIEW'
}
const VERDICT: Record<string, string> = { PASS: C.green, FAIL: C.red }
const isEmpty = (v: ToolVal | null | undefined) => v === undefined || v === '' || v === null

type Judgement = { checks: CheckResult[]; summary: string; verdict: string }
/** What the AI says about the answers. Fails with its reason. */
async function askAi(toolId: string, shipmentId: string, data: object): Promise<Judgement> {
  const r = await fetch('/api/tools/ai', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'run', toolId, shipmentId, data }),
  })
  const j = await r.json().catch(() => ({ ok: false, error: 'No answer' }))
  if (!j.ok) throw new Error(j.error)
  const res = j.result
  const checks = ((res.checks || []) as CheckResult[]).map(({ category, rule, result, note }) => ({
    ...{ category, rule, result, note: note || '' },
  }))
  return { checks, summary: res.summary || '', verdict: res.verdict || '' }
}

/** The rules of the tool, with what was said about each of them the last time */
const startOf = (tool: SystemTool, existing: ToolRun | null): CheckResult[] =>
  tool.checks.map(c => {
    const old = existing?.checks?.find(x => x.category === c.category && x.rule === c.rule)
    return { ...c, result: old?.result || '', note: old?.note || '' }
  })

type Props = { tool: SystemTool; shipmentId: string; existing: ToolRun | null }
/** The answers, the rules and the verdict of one use of a tool, and how they are saved */
function useToolRun({ tool, shipmentId, existing }: Props) {
  const supabase = createClient()
  const { flash, node: toast } = useToast()
  const [data, setData] = useState<Record<string, ToolVal>>(existing?.data || {})
  const [checks, setChecks] = useState(() => startOf(tool, existing))
  const [summary, setSummary] = useState<string>(existing?.ai_summary || '')
  const [aiVerdict, setVerdict] = useState<string>(existing?.verdict || '')
  const [busy, setBusy] = useState(false)
  const [aiBusy, setAiBusy] = useState(false)
  const byAi = tool.kind === 'AI'
  const verdict = byAi ? aiVerdict || null : verdictOf(checks)

  /** Says which answers are missing; true when none is */
  const complete = () => {
    const missing = tool.fields.filter(f => f.required && isEmpty(data[f.key])).map(f => f.label)
    if (missing.length) flash(`Fill in: ${missing.join(', ')}`, false)
    return !missing.length
  }
  async function save(now = { checks, ai_summary: summary || null, verdict }) {
    if (!complete()) return
    setBusy(true)
    const row = { tool_id: tool.id, shipment_id: shipmentId, data, ...now, updated_at: new Date().toISOString() }
    const { error } = await saveToolRun(supabase, row)
    setBusy(false)
    if (error) flash(errMsg(error), false)
    else flash('Saved')
  }
  async function runAi() {
    if (!complete()) return
    setAiBusy(true)
    try {
      const said = await askAi(tool.id, shipmentId, data)
      setChecks(said.checks)
      setSummary(said.summary)
      setVerdict(said.verdict)
      await save({ checks: said.checks, ai_summary: said.summary, verdict: said.verdict || null })
    } catch (e) {
      flash(errorText(e), false)
    }
    setAiBusy(false)
  }
  const change = (i: number, part: Partial<CheckResult>) =>
    setChecks(cs => cs.map((x, j) => (j === i ? { ...x, ...part } : x)))
  const put = (key: string, x: ToolVal) => {
    setData(d => ({ ...d, [key]: x }))
    if (!byAi) return
    // the AI judged the answers as they were: with another answer it has to look again
    setChecks(startOf(tool, null))
    setSummary('')
    setVerdict('')
  }
  return { toast, data, put, checks, change, summary, byAi, verdict, busy, aiBusy, save, runAi }
}
type Run = ReturnType<typeof useToolRun>

const Details = ({ tool, run: { data, put } }: { tool: SystemTool; run: Run }) => (
  <Panel title="DETAILS">
    <div
      style={{
        padding: 16,
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))',
        gap: 12,
      }}
    >
      {tool.fields.map(f => (
        <div key={f.key} style={f.type === 'LONG_TEXT' ? { gridColumn: '1 / -1' } : undefined}>
          <Field label={f.label.toUpperCase()} required={f.required}>
            <Answer f={f} val={data[f.key] ?? ''} put={x => put(f.key, x)} />
          </Field>
        </div>
      ))}
    </div>
  </Panel>
)
const Rules = ({ run: { checks, change, byAi, verdict: v } }: { run: Run }) => (
  <Panel
    title={byAi ? 'RULES (CHECKED BY THE AI)' : 'RULES'}
    right={v ? <Badge color={VERDICT[v] ?? C.amber}>{v}</Badge> : undefined}
  >
    <div style={{ padding: 12, display: 'grid', gap: 8 }}>
      {checks.map((c, i) => (
        <Rule key={i} c={c} byAi={byAi} change={part => change(i, part)} />
      ))}
    </div>
  </Panel>
)

const Buttons = ({ saved, run }: { saved?: string | null; run: Run }) => (
  <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
    {saved && (
      <span style={{ flex: 1, fontSize: 12, color: C.faint, alignSelf: 'center' }}>
        Last saved {momentText(saved, 'en-GB')}
      </span>
    )}
    <Btn variant="ghost" disabled={run.busy} onClick={() => run.save()}>
      {run.busy ? 'SAVING…' : 'SAVE'}
    </Btn>
    {run.byAi && (
      <Btn color={C.purple} disabled={run.aiBusy} onClick={run.runAi}>
        {run.aiBusy ? 'CHECKING…' : '✦ CHECK WITH AI'}
      </Btn>
    )}
  </div>
)

export default function ToolRunForm(p: Props) {
  const { tool } = p
  const run = useToolRun(p)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {run.toast}
      {tool.description && <div style={{ fontSize: 14, color: C.sec }}>{tool.description}</div>}
      {tool.instructions && !run.byAi && (
        <div style={{ fontSize: 13, color: C.faint, lineHeight: 1.6 }}>{tool.instructions}</div>
      )}
      {tool.fields.length > 0 && <Details tool={tool} run={run} />}
      {run.checks.length > 0 && <Rules run={run} />}
      {run.byAi && run.summary && (
        <Panel title="AI SUMMARY">
          <div style={{ padding: 16, fontSize: 14, color: C.sec, lineHeight: 1.6 }}>{run.summary}</div>
        </Panel>
      )}
      <Buttons saved={p.existing?.updated_at} run={run} />
    </div>
  )
}
