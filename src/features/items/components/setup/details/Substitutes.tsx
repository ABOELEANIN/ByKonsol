'use client'
import { todayIso } from '@/shared/lib/format'
import { Btn, C, exo, Input, mono, Td, Th } from '@/shared/ui/kit'
import { asRow, lab, Search, Section, type Any } from '../shared'
import type { DetailsM } from '../useDetailsTab'

/** The goods and services that can replace this one. */
export function Substitutes({ m }: { m: DetailsM }) {
  const { supabase, tenant, d, subs, setSubs, w } = m
  const change = (k: number, to: Partial<Any>) =>
    setSubs(rows => rows.map((row, j) => (j === k ? { ...row, ...to } : row)))
  return (
    <Section
      title="SUBSTITUTE GOODS & SERVICES"
      sub="GOODS & SERVICES THAT CAN REPLACE THIS ONE"
      right={
        w && (
          <Btn
            small
            onClick={() =>
              setSubs(c => [
                ...c,
                asRow({
                  code: '',
                  name: '',
                  priority: String(c.length + 1),
                  ratio: '1',
                  from: todayIso(),
                  to: '',
                  note: '',
                }),
              ])
            }
          >
            + ADD
          </Btn>
        )
      }
    >
      {subs.length === 0 ? (
        <div style={lab}>NONE</div>
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>SUBSTITUTE</Th>
              <Th>PRIORITY</Th>
              <Th>QTY PER 1</Th>
              <Th>FROM</Th>
              <Th>TO</Th>
              <Th>NOTE</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {subs.map((c, k) => (
              <tr key={k}>
                <Td style={{ width: 280 }}>
                  <Search
                    rpc="fn_itemx_item_search"
                    supabase={supabase}
                    tenant={tenant}
                    value={c.code}
                    disabled={!w}
                    onPick={h => change(k, { code: h.code, name: h.name })}
                    keyOf={h => h.code}
                    render={h => (
                      <>
                        <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.code}</span>
                        <span style={{ fontFamily: exo, color: C.sec, fontSize: 12, flex: 1 }}>{h.name}</span>
                      </>
                    )}
                  />
                </Td>
                {(['priority', 'ratio'] as const).map(f => (
                  <Td key={f} style={{ width: 90 }}>
                    <Input
                      type="number"
                      value={c[f]}
                      disabled={!w}
                      onChange={e => change(k, { [f]: e.target.value })}
                    />
                  </Td>
                ))}
                {(['from', 'to'] as const).map(f => (
                  <Td key={f} style={{ width: 150 }}>
                    <Input type="date" value={c[f]} disabled={!w} onChange={e => change(k, { [f]: e.target.value })} />
                  </Td>
                ))}
                <Td>
                  <Input value={c.note} disabled={!w} onChange={e => change(k, { note: e.target.value })} />
                </Td>
                <Td>
                  {w && (
                    <Btn
                      small
                      variant="ghost"
                      color="#FB7185"
                      onClick={() => setSubs(xs => xs.filter((_, j) => j !== k))}
                    >
                      REMOVE
                    </Btn>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {(d?.substitute_for || []).length > 0 && (
        <div style={{ ...lab, marginTop: 8 }}>
          THIS CAN REPLACE · <span style={{ color: C.text }}>{(d?.substitute_for || []).join(', ')}</span>
        </div>
      )}
    </Section>
  )
}
