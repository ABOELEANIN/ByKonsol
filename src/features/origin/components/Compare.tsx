import { useState } from 'react'
import { Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Origin } from '../hooks/useOrigin'
import {
  choices,
  hasAlternatives,
  outcomeName,
  qty,
  type AgreementResult,
  type Comparison,
  type Home,
  type RuleResult,
} from '../lib/origin'
import { State } from './parts'

const GROUPS: Record<string, string> = { NON_ORIGINATING: 'Foreign materials', VALUE_ADDED: 'Added value' }

/** Foreign materials 50 % · at most 20 % */
function Share({ r }: { r: RuleResult }) {
  const name = GROUPS[r.group_code]
  return (
    <>
      {name ? <Word>{name}</Word> : <Value>{r.group_code}</Value>} <Value>{qty(r.actual_pct)} % · </Value>
      <Word>{r.measure === 'MIN_PCT' ? 'at least' : 'at most'}</Word> <Value>{qty(r.threshold)} %</Value>
    </>
  )
}

function Rule({ r }: { r: RuleResult }) {
  return (
    <div>
      <Value>{r.passed ? '✓' : '✗'} </Value>
      {r.measure === 'EQUALS' ? (
        <>
          <Word>Made under the customs regime</Word> <Value>{r.group_code}</Value>
        </>
      ) : (
        <Share r={r} />
      )}{' '}
      {r.provisional && <Word>Rule not confirmed</Word>}
    </div>
  )
}

function Rules({ rules }: { rules: RuleResult[] }) {
  return (
    <>
      {hasAlternatives(rules) && <Hint>One of these rules is enough:</Hint>}
      {rules.map(r => (
        <Rule key={r.rule_set + r.rule_code} r={r} />
      ))}
    </>
  )
}

function Agreement({ a }: { a: AgreementResult }) {
  return (
    <tr>
      <Td style={{ ...nowrap, color: C.text }}>
        <Value>{a.scheme_code}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{a.name}</Value>
        </div>
      </Td>
      <Td>
        <State code={a.state} name={outcomeName(a.state)} />
      </Td>
      <Td>{a.why ? <Word>{a.why}</Word> : <Rules rules={a.rules} />}</Td>
    </tr>
  )
}

function Result({ r }: { r: Comparison }) {
  return (
    <>
      {r.unknown.length > 0 && (
        <div style={{ padding: '10px 16px', color: C.orange, fontSize: 13 }}>
          <Word>The origin of these materials is not known. They count as foreign:</Word>{' '}
          <Value>{r.unknown.map(u => `${u.item_code} · ${u.lot_no} · ${qty(u.qty)}`).join(', ')}</Value>
        </div>
      )}
      <Table heads={['AGREEMENT', 'RESULT', 'RULES']}>
        {r.agreements.map(a => (
          <Agreement key={a.scheme_code} a={a} />
        ))}
      </Table>
    </>
  )
}

/** One export under every agreement. Each has its own rule, so the same goods can meet one and fail another. */
export function Compare({ m, home }: { m: Origin; home: Home }) {
  const [f, setF] = useState({ key: '', value: '' })
  const set = (part: Partial<typeof f>) => {
    m.forget()
    setF({ ...f, ...part })
  }
  return (
    <Card title="COMPARE AGREEMENTS">
      <div style={{ padding: 16 }}>
        <div style={{ ...grid, alignItems: 'end' }}>
          <Field label="EXPORT" required>
            <Select
              value={f.key}
              onChange={key => set({ key })}
              placeholder="Choose an export"
              options={choices(home, 'ISSUED')}
            />
          </Field>
          <Field label="EX-WORKS VALUE" required>
            <Input type="number" min={0} step="any" value={f.value} onChange={e => set({ value: e.target.value })} />
          </Field>
          <div>
            <Btn disabled={m.busy || !f.key || !(Number(f.value) > 0)} onClick={() => m.compare(f.key, f.value)}>
              COMPARE
            </Btn>
          </div>
        </div>
        <Hint>
          Each agreement is checked by its own rules. A result is no approval of an authority, and nothing is stored.
        </Hint>
      </div>
      {home.exports.length === 0 && <Empty>No exports have been written off yet.</Empty>}
      {m.result && <Result r={m.result} />}
    </Card>
  )
}
