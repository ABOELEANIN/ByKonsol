import type { ReactNode } from 'react'
import { TAXES } from '@/features/customs/names'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useFinance'
import { remedyForm, type Rules, tariffForm } from '../lib/finance'
import { Small } from './parts'

const Add = ({ press, children }: { press: () => void; children: string }) => (
  <Btn small onClick={press}>
    {children}
  </Btn>
)
function List(p: { title: string; hint: string; none: string; add: ReactNode; heads: string[]; rows: ReactNode[] }) {
  return (
    <Card title={p.title} right={p.add}>
      <div style={{ padding: '10px 14px' }}>
        <Hint>{p.hint}</Hint>
      </div>
      {p.rows.length === 0 ? <Empty>{p.none}</Empty> : <Table heads={p.heads}>{p.rows}</Table>}
    </Card>
  )
}

/** Extra duties and versions of the tariff. One list for everybody; the Portal Super Admin keeps it. */
export function RulesView({ m, rules }: { m: Loaded; rules: Rules }) {
  const edit = m.home.super
  return (
    <>
      <List
        title="ANTI-DUMPING AND SAFEGUARD DUTY"
        hint="These duties come on top of the customs duty, for one HS code and one country of origin, and also when a trade agreement frees the goods from customs duty."
        none="No anti-dumping or safeguard duty is entered yet."
        add={edit && <Add press={() => m.rule.open(remedyForm())}>+ NEW DUTY</Add>}
        heads={['TAX', 'HS CODE', 'COUNTRY OF ORIGIN', 'RATE', 'GOODS THAT THE RULE MEANS', 'DECISION', 'VALID', '']}
        rows={rules.remedies.map(r => (
          <tr key={r.id}>
            <Td style={{ color: C.text }}>
              <Word>{TAXES[r.kind]}</Word>
            </Td>
            <Td>
              <Value>{r.hs}</Value>
            </Td>
            <Td>{r.origin ? <Value>{r.origin}</Value> : <Word>All countries</Word>}</Td>
            <Td>
              <Value>{`${Number(r.rate)}%`}</Value>
            </Td>
            <Td>
              <Typed>{r.goods}</Typed>
              {!r.whole && (
                <div style={{ fontSize: 12 }}>
                  <Word>Only some goods: the app says it and counts nothing</Word>
                </div>
              )}
            </Td>
            <Td>
              <Value>{r.decision}</Value>
            </Td>
            <Td style={nowrap}>
              <Value>{`${r.from} – ${r.to ?? '…'}`}</Value>
            </Td>
            <Td>{edit && <Small press={() => m.rule.open(remedyForm(r))}>EDIT</Small>}</Td>
          </tr>
        ))}
      />
      <List
        title="VERSIONS OF THE TARIFF"
        hint="Each version counts until the next one begins. A declaration shows the version of its own day."
        none="No version of the tariff is entered yet."
        add={edit && <Add press={() => m.rule.open(tariffForm())}>+ NEW VERSION</Add>}
        heads={['NAME', 'FIRST DAY', 'SOURCE', 'NOTE', '']}
        rows={rules.versions.map(v => (
          <tr key={v.id}>
            <Td style={{ color: C.text }}>
              <Value>{v.name}</Value>
            </Td>
            <Td style={nowrap}>
              <Value>{v.from}</Value>
            </Td>
            <Td>
              <Typed>{v.source ?? '—'}</Typed>
            </Td>
            <Td>
              <Typed>{v.note ?? '—'}</Typed>
            </Td>
            <Td>{edit && <Small press={() => m.rule.open(tariffForm(v))}>EDIT</Small>}</Td>
          </tr>
        ))}
      />
    </>
  )
}
