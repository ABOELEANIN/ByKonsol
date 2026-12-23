'use client'
import { errorText } from '@/shared/lib/format'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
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

export default function ToolRunForm({
  tool,
  shipmentId,
  existing,
}: {
  tool: SystemTool
  shipmentId: string
  existing: ToolRun | null
}) {
  const supabase = createClient()
  const { flash, node: toast } = useToast()
  const [data, setData] = useState<Record<string, ToolVal>>(existing?.data || {})
  const [checks, setChecks] = useState<CheckResult[]>(() =>
    tool.checks.map(c => {
      const old = (existing?.checks || []).find(x => x.category === c.category && x.rule === c.rule)
      return { ...c, result: old?.result || '', note: old?.note || '' }
    }),
  )
  const [summary, setSummary] = useState<string>(existing?.ai_summary || '')
  const [verdict, setVerdict] = useState<string>(existing?.verdict || '')
  const [busy, setBusy] = useState(false)
  const [aiBusy, setAiBusy] = useState(false)

  const missing = tool.fields
    .filter(f => f.required && (data[f.key] === undefined || data[f.key] === '' || data[f.key] === null))
    .map(f => f.label)
  const autoVerdict = () =>
    checks.length === 0
      ? null
      : checks.some(c => c.result === 'FAIL')
        ? 'FAIL'
        : checks.every(c => c.result === 'PASS' || c.result === 'NA')
          ? 'PASS'
          : 'REVIEW'

  async function save(over?: { checks?: CheckResult[]; summary?: string; verdict?: string | null }) {
    if (missing.length) {
      flash(`Fill in: ${missing.join(', ')}`, false)
      return false
    }
    setBusy(true)
    const row = {
      tool_id: tool.id,
      shipment_id: shipmentId,
      data,
      checks: over?.checks || checks,
      ai_summary: over?.summary ?? (summary || null),
      verdict: over?.verdict !== undefined ? over.verdict : tool.kind === 'AI' ? verdict || null : autoVerdict(),
      updated_at: new Date().toISOString(),
    }
    const { error } = await saveToolRun(supabase, row)
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return false
    }
    flash('Saved')
    return true
  }

  async function runAi() {
    if (missing.length) {
      flash(`Fill in: ${missing.join(', ')}`, false)
      return
    }
    setAiBusy(true)
    try {
      const r = await fetch('/api/tools/ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'run', toolId: tool.id, shipmentId, data }),
      })
      const j = await r.json().catch(() => ({ ok: false, error: 'No answer' }))
      if (!j.ok) throw new Error(j.error)
      const res = j.result
      const next: CheckResult[] = ((res.checks || []) as CheckResult[]).map(c => ({
        category: c.category,
        rule: c.rule,
        result: c.result,
        note: c.note || '',
      }))
      setChecks(next)
      setSummary(res.summary || '')
      setVerdict(res.verdict || '')
      await save({ checks: next, summary: res.summary || '', verdict: res.verdict || null })
    } catch (e) {
      flash(errorText(e), false)
    }
    setAiBusy(false)
  }

  const v = tool.kind === 'AI' ? verdict : autoVerdict()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {toast}
      {tool.description && <div style={{ fontSize: 14, color: C.sec }}>{tool.description}</div>}
      {tool.instructions && tool.kind !== 'AI' && (
        <div style={{ fontSize: 13, color: C.faint, lineHeight: 1.6 }}>{tool.instructions}</div>
      )}

      {tool.fields.length > 0 && (
        <Panel title="DETAILS">
          <div
            style={{
              padding: 16,
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))',
              gap: 12,
            }}
          >
            {tool.fields.map(f => {
              const val = data[f.key] ?? ''
              const put = (x: ToolVal) => setData(d => ({ ...d, [f.key]: x }))
              const wide = f.type === 'LONG_TEXT'
              return (
                <div key={f.key} style={wide ? { gridColumn: '1 / -1' } : undefined}>
                  <Field label={f.label.toUpperCase()} required={f.required}>
                    {f.type === 'LONG_TEXT' ? (
                      <TextArea rows={6} value={val} onChange={e => put(e.target.value)} style={area} />
                    ) : f.type === 'DROPDOWN' ? (
                      <Select
                        value={String(val)}
                        placeholder="Choose…"
                        onChange={put}
                        options={(f.options || []).map(o => ({ value: o, label: o }))}
                      />
                    ) : f.type === 'YES_NO' ? (
                      <Select
                        value={String(val)}
                        placeholder="Choose…"
                        onChange={put}
                        options={[
                          { value: 'YES', label: 'Yes' },
                          { value: 'NO', label: 'No' },
                        ]}
                      />
                    ) : (
                      <Input
                        type={
                          f.type === 'NUMBER' || f.type === 'CURRENCY' ? 'number' : f.type === 'DATE' ? 'date' : 'text'
                        }
                        value={val}
                        onChange={e =>
                          put(
                            f.type === 'NUMBER' || f.type === 'CURRENCY'
                              ? e.target.value === ''
                                ? ''
                                : Number(e.target.value)
                              : e.target.value,
                          )
                        }
                      />
                    )}
                  </Field>
                </div>
              )
            })}
          </div>
        </Panel>
      )}

      {checks.length > 0 && (
        <Panel
          title={tool.kind === 'AI' ? 'RULES (CHECKED BY THE AI)' : 'RULES'}
          right={v ? <Badge color={v === 'PASS' ? C.green : v === 'FAIL' ? C.red : C.amber}>{v}</Badge> : undefined}
        >
          <div style={{ padding: 12, display: 'grid', gap: 8 }}>
            {checks.map((c, i) => (
              <div
                key={i}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '130px 1fr 150px',
                  gap: 10,
                  alignItems: 'start',
                  borderLeft: `3px solid ${RES[c.result]}`,
                  paddingLeft: 10,
                }}
              >
                <span style={{ fontSize: 12, color: C.faint }}>{c.category}</span>
                <div>
                  <div style={{ fontSize: 13, color: C.text }}>{c.rule}</div>
                  {tool.kind === 'AI' ? (
                    c.note ? (
                      <div style={{ fontSize: 12, color: C.sec, marginTop: 2 }}>{c.note}</div>
                    ) : null
                  ) : (
                    <Input
                      value={c.note || ''}
                      placeholder="Note (optional)"
                      style={{ marginTop: 6, padding: '6px 10px', fontSize: 13 }}
                      onChange={e => setChecks(cs => cs.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))}
                    />
                  )}
                </div>
                {tool.kind === 'AI' ? (
                  <span style={{ fontSize: 12, color: RES[c.result], textAlign: 'right' }}>
                    {c.result || 'NOT CHECKED'}
                  </span>
                ) : (
                  <Select
                    value={c.result}
                    placeholder="Not checked"
                    onChange={r =>
                      setChecks(cs => cs.map((x, j) => (j === i ? { ...x, result: r as CheckResult['result'] } : x)))
                    }
                    options={[
                      { value: 'PASS', label: 'Pass' },
                      { value: 'FAIL', label: 'Fail' },
                      { value: 'NA', label: 'Not applicable' },
                    ]}
                  />
                )}
              </div>
            ))}
          </div>
        </Panel>
      )}

      {tool.kind === 'AI' && summary && (
        <Panel title="AI SUMMARY">
          <div style={{ padding: 16, fontSize: 14, color: C.sec, lineHeight: 1.6 }}>{summary}</div>
        </Panel>
      )}

      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        {existing?.updated_at && (
          <span style={{ flex: 1, fontSize: 12, color: C.faint, alignSelf: 'center' }}>
            Last saved {new Date(existing.updated_at).toLocaleString('en-GB', { timeZone: 'Africa/Cairo' })}
          </span>
        )}
        <Btn variant="ghost" disabled={busy} onClick={() => save()}>
          {busy ? 'SAVING…' : 'SAVE'}
        </Btn>
        {tool.kind === 'AI' && (
          <Btn color={C.purple} disabled={aiBusy} onClick={runAi}>
            {aiBusy ? 'CHECKING…' : '✦ CHECK WITH AI'}
          </Btn>
        )}
      </div>
    </div>
  )
}
