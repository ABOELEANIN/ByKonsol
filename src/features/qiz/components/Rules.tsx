import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, num, Table, Value } from '@/shared/ui/register'
import type { QizPage } from '../hooks/useQiz'
import { CONTENTS, labelIn, RULE_METHODS, ruleForm, ruleName, type Home, type RuleForm } from '../lib/qiz'
import { FormWindow } from './parts'

/** Which share each content needs, and the source that says so */
export function Rules({ m, home }: { m: QizPage; home: Home }) {
  return (
    <Card
      title="SHARES THAT ARE REQUIRED"
      right={
        home.is_admin && (
          <Btn small onClick={() => m.rule.open(ruleForm())}>
            + NEW RULE
          </Btn>
        )
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          The rules are the same for every organization, and a portal admin keeps them. While nobody has confirmed the
          source of a rule, a period that meets it is only met with a condition.
        </Hint>
      </div>
      {home.rules.length === 0 ? (
        <Empty>No rules yet.</Empty>
      ) : (
        <Table heads={['RULE', 'WHAT COUNTS', 'AT LEAST', 'VALID', 'SOURCE', 'CONFIRMED', '']}>
          {home.rules.map(r => (
            <tr key={r.id}>
              <Td style={{ color: C.text }}>{ruleName(r.rule_code)}</Td>
              <Td>
                {r.counts.map(c => (
                  <div key={c}>{labelIn(CONTENTS, c)}</div>
                ))}
              </Td>
              <Td style={num}>
                <Value>{r.min_pct} %</Value>
                <div style={{ color: C.faint, fontSize: 12, whiteSpace: 'normal' }}>
                  {labelIn(RULE_METHODS, r.method)}
                </div>
              </Td>
              <Td style={nowrap}>
                <Value>
                  {r.effective_from} – {r.effective_to || '…'}
                </Value>
              </Td>
              <Td>
                <Value>
                  {r.url ? (
                    <a href={r.url} target="_blank" rel="noreferrer" style={{ color: C.sec }}>
                      {r.source}
                    </a>
                  ) : (
                    r.source
                  )}
                </Value>
              </Td>
              <Td style={nowrap}>
                {r.verified_on ? <Value>{r.verified_on}</Value> : <Badge color={C.amber}>Not confirmed</Badge>}
              </Td>
              <Td>
                {home.is_admin && (
                  <Btn small variant="ghost" onClick={() => m.rule.open(ruleForm(r))}>
                    EDIT
                  </Btn>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function RuleWindow({ m, home }: { m: QizPage; home: Home }) {
  const { row: f, change, close } = m.rule
  if (!f) return null
  const set = (part: Partial<RuleForm>) => change(x => ({ ...x, ...part }))
  const tick = (c: string, on: boolean) => set({ counts: on ? [...f.counts, c] : f.counts.filter(x => x !== c) })
  return (
    <FormWindow title={f.id ? 'EDIT RULE' : 'NEW RULE'} busy={m.busy} close={close} save={() => m.saveRule(f)}>
      <div style={grid}>
        <Field label="CODE" required>
          <Input value={f.rule_code} maxLength={30} onChange={e => set({ rule_code: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="AT LEAST, IN %" required>
          <Input type="number" step="any" value={f.min_pct} onChange={e => set({ min_pct: e.target.value })} />
        </Field>
        <Field label="SHARE OF WHAT" required>
          <Select value={f.method} onChange={method => set({ method })} options={RULE_METHODS} />
        </Field>
        <Field label="LEGAL SOURCE" required>
          <Select
            value={f.source_id}
            placeholder="Choose"
            onChange={source_id => set({ source_id })}
            options={home.sources.map(s => ({ value: s.id, label: s.name }))}
          />
        </Field>
        <Field label="VALID FROM" required>
          <Input type="date" value={f.effective_from} onChange={e => set({ effective_from: e.target.value })} />
        </Field>
        <Field label="VALID TO">
          <Input type="date" value={f.effective_to} onChange={e => set({ effective_to: e.target.value })} />
        </Field>
        <Field label="NOTE">
          <Input value={f.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
      {CONTENTS.filter(c => c.value !== 'OTHER').map(c => (
        <label key={c.value} style={{ display: 'flex', gap: 8, color: C.sec, fontSize: 13, marginTop: 8 }}>
          <input type="checkbox" checked={f.counts.includes(c.value)} onChange={e => tick(c.value, e.target.checked)} />
          <span>{c.label}</span>
        </label>
      ))}
    </FormWindow>
  )
}
