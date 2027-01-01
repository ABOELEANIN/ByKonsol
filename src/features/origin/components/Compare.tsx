import { useRef, useState } from 'react'
import { PrintButton } from '@/features/documents/print'
import { downloadCsv } from '@/shared/lib/download'
import { Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Origin } from '../hooks/useOrigin'
import {
  checkFile,
  choices,
  hasAlternatives,
  outcomeName,
  qty,
  type AgreementResult,
  type Comparison,
  type ExportUse,
  type Home,
  type RuleResult,
} from '../lib/origin'
import { versionName } from '../lib/rules'
import { GROUPS, Notes, State } from './parts'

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
  const version = versionName(r.protocol_version)
  return (
    <div style={{ marginBottom: 4 }}>
      <Value>{r.passed ? '✓' : '✗'} </Value>
      {version && (
        <>
          <Word>{version}</Word>
          {' · '}
        </>
      )}
      {r.measure === 'EQUALS' ? (
        <>
          <Word>Made under the customs regime</Word> <Value>{r.group_code}</Value>
        </>
      ) : (
        <Share r={r} />
      )}{' '}
      {r.basis && r.protocol_version && <Word>{r.basis === 'VALUE' ? 'by value' : 'by weight'}</Word>}{' '}
      {r.provisional && <Word>Rule not confirmed</Word>}
      <Notes r={r} />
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

/** Where the rules of the agreement were read, and whether a person has compared them with the law */
function Law({ source }: { source: AgreementResult['source'] }) {
  if (!source) return <Word>No source found</Word>
  return (
    <>
      {source.url ? (
        <a href={source.url} target="_blank" rel="noreferrer noopener" style={{ color: C.blue }}>
          {source.law}
        </a>
      ) : (
        <Value>{source.law}</Value>
      )}
      <div style={{ color: C.faint, fontSize: 12 }}>
        {source.confirmed_on ? <Value>{source.confirmed_on}</Value> : <Word>Not confirmed</Word>}
      </div>
    </>
  )
}

function Agreement({ a }: { a: AgreementResult }) {
  return (
    <tr>
      <Td style={{ ...nowrap, color: C.text }}>
        <Value>{a.short || a.scheme_code}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{a.name}</Value>
        </div>
      </Td>
      <Td>
        <State code={a.state} name={outcomeName(a.state)} />
      </Td>
      <Td>{a.why ? <Word>{a.why}</Word> : <Rules rules={a.rules} />}</Td>
      <Td>
        <Law source={a.source} />
      </Td>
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
      <Table heads={['AGREEMENT', 'RESULT', 'RULES', 'LEGAL SOURCE']}>
        {r.agreements.map(a => (
          <Agreement key={a.scheme_code} a={a} />
        ))}
      </Table>
    </>
  )
}

const aboutFile = (e: ExportUse, value: string) => ({
  ...{ DECLARATION: e.declaration_no, CODE: e.item_code, QUANTITY: e.quantity, UNIT: e.uom, DAY: e.as_of },
  'EX-WORKS VALUE': Number(value),
})

/** Which goods were checked: a printed page has to say it by itself */
function About({ use, value }: { use: ExportUse; value: string }) {
  return (
    <>
      <Table heads={['EXPORT', 'GOODS', 'QUANTITY', 'DAY', 'EX-WORKS VALUE']}>
        <tr>
          {[use.declaration_no || '—', use.item_code, `${qty(use.quantity)} ${use.uom}`, use.as_of, value].map(
            (x, i) => (
              <Td key={i} style={nowrap}>
                <Value>{x}</Value>
              </Td>
            ),
          )}
        </tr>
      </Table>
      <Hint>Each agreement is checked by its own rules. A result is no approval of an authority.</Hint>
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
  const area = useRef<HTMLDivElement>(null)
  const use = home.exports.find(e => String(e.consumption_id) === f.key)
  return (
    <Card
      title="COMPARE AGREEMENTS"
      right={
        m.result &&
        use && (
          <div style={{ display: 'flex', gap: 6 }}>
            <PrintButton area={area} title="Check of origin under every agreement" flash={m.flash} />
            <Btn
              small
              variant="ghost"
              onClick={() =>
                m.result && downloadCsv(`origin-${use.item_code}`, checkFile(aboutFile(use, f.value), m.result))
              }
            >
              DOWNLOAD
            </Btn>
          </div>
        )
      }
    >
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
      {m.result && use && (
        <div ref={area}>
          <About use={use} value={f.value} />
          <Result r={m.result} />
        </div>
      )}
    </Card>
  )
}
