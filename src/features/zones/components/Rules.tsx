import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Zones } from '../hooks/useZones'
import { BASES, labelIn, ZONES, lawOf, ruleForm, type Home, type RuleForm } from '../lib/zones'
import { FormWindow } from './parts'

/** On which value customs works out the duty when goods made in a zone are sold in the country */
export function Rules({ m, home }: { m: Zones; home: Home }) {
  return (
    <Card
      title="VALUATION RULES"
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
          The rules are the same for every organization. Each one names the law it comes from. While nobody has
          confirmed that law, an approval needs a written reason.
        </Hint>
      </div>
      {home.rules.length === 0 ? (
        <Empty>No valuation rules yet.</Empty>
      ) : (
        <Table heads={['ZONE', 'DUTY IS WORKED OUT ON', 'VALID', 'LAW AND ARTICLE', 'CONFIRMED', 'NOTE', '']}>
          {home.rules.map(r => (
            <tr key={r.id}>
              <Td>
                <Word>{labelIn(ZONES, r.regime)}</Word> <Value>{r.jurisdiction}</Value>
              </Td>
              <Td style={{ color: C.text }}>
                <Word>{labelIn(BASES, r.basis)}</Word>
                {r.with_costs && <Hint>With manufacturing and operating cost</Hint>}
                {r.capped && <Hint>Never more than the duty on the product</Hint>}
              </Td>
              <Td style={nowrap}>
                <Value>
                  {r.effective_from} – {r.effective_to || '…'}
                </Value>
              </Td>
              <Td>
                <Value>{lawOf(r)}</Value>
              </Td>
              <Td style={nowrap}>
                {r.verified_on ? <Value>{r.verified_on}</Value> : <Badge color={C.amber}>Not confirmed</Badge>}
              </Td>
              <Td>
                <Value>{r.note || '—'}</Value>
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

const Tick = ({ on, set, children }: { on: boolean; set: (on: boolean) => void; children: string }) => (
  <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: C.sec, fontSize: 13, marginTop: 8 }}>
    <input type="checkbox" checked={on} onChange={e => set(e.target.checked)} />
    <span>{children}</span>
  </label>
)

export function RuleWindow({ m, home }: { m: Zones; home: Home }) {
  const { row: r, change, close } = m.rule
  if (!r) return null
  const set = (part: Partial<RuleForm>) => change(x => ({ ...x, ...part }))
  // a rule that a certificate used keeps its content; only its last day may still change
  const used = home.certificates.some(c => c.rule_id === r.id && ['APPROVED', 'RELEASED'].includes(c.status))
  const save = () => (used && r.id ? m.endRule(r.id, r.effective_to) : m.saveRule(r))
  return (
    <FormWindow title={r.id ? 'EDIT RULE' : 'NEW RULE'} busy={m.busy} close={close} save={save}>
      {used && <Hint>A certificate uses this rule, so only its last day can change. Add a new rule after it.</Hint>}
      <div style={grid}>
        <Field label="ZONE">
          <Select value={r.regime} disabled={used} onChange={regime => set({ regime })} options={ZONES} />
        </Field>
        <Field label="DUTY IS WORKED OUT ON">
          <Select value={r.basis} disabled={used} onChange={basis => set({ basis })} options={BASES} />
        </Field>
        <Field label="LEGAL SOURCE" required>
          <Select
            value={r.source_id}
            disabled={used}
            onChange={source_id => set({ source_id })}
            placeholder="Choose"
            options={home.sources.map(s => ({ value: s.id, label: lawOf(s) }))}
          />
        </Field>
        <Field label="VALID FROM" required>
          <Input
            type="date"
            value={r.effective_from}
            disabled={used}
            onChange={e => set({ effective_from: e.target.value })}
          />
        </Field>
        <Field label="VALID TO" required={used}>
          <Input type="date" value={r.effective_to} onChange={e => set({ effective_to: e.target.value })} />
        </Field>
        <Field label="NOTE">
          <Input value={r.note} disabled={used} maxLength={2000} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
      {!used && r.basis === 'FOREIGN_PARTS' && (
        <Tick on={r.with_costs} set={with_costs => set({ with_costs })}>
          The law counts manufacturing and operating cost too
        </Tick>
      )}
      {!used && (
        <Tick on={r.capped} set={capped => set({ capped })}>
          Never more than the duty on the product
        </Tick>
      )}
    </FormWindow>
  )
}
