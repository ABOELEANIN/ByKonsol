'use client'

import { mono, C, exo, Badge, Btn, Field, Input, Th, Td } from '@/shared/ui/kit'
import { itemDisplayName } from '@/shared/lib/itemName'
import { KIND_COLOR, lab, LOSS_LABEL, fmt } from './recipesShared'
import type { Any } from './recipesShared'
import type { RecipeModel } from './useRecipe'

/** Every level under the goods, with what is needed and lost. */
function LevelsTable({ rows }: { rows: Any[] }) {
  return (
    <div style={{ overflow: 'auto', border: `1px solid ${C.border}`, borderRadius: 6 }}>
      <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
        <thead style={{ background: C.surface }}>
          <tr>
            <Th>GOODS/SERVICE</Th>
            <Th>TYPE</Th>
            <Th>NEEDED</Th>
            <Th>LOSS</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <Td style={{ whiteSpace: 'nowrap' }}>
                <span style={{ paddingInlineStart: Number(r.depth) * 18, fontFamily: mono, color: C.text }}>
                  {r.depth ? '└ ' : ''}
                  {r.item_code}
                </span>
                <span style={{ fontFamily: exo, fontSize: 11, color: C.faint, marginInlineStart: 8 }}>
                  {itemDisplayName(r)}
                </span>
              </Td>
              <Td>
                <Badge color={KIND_COLOR[r.kind] || C.muted}>{r.type_code}</Badge>
              </Td>
              <Td style={{ fontFamily: mono, textAlign: 'end', whiteSpace: 'nowrap' }}>
                {fmt(r.qty)} {r.uom}
              </Td>
              <Td style={{ fontFamily: mono, fontSize: 11, whiteSpace: 'nowrap' }}>
                {((r.losses || []) as Any[])
                  .map(x => `${LOSS_LABEL[x.loss_class] || x.loss_class} ${fmt(x.loss_pct)}%`)
                  .join(' + ')}
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** What is not made here, added up. */
function BuyTable({ rows }: { rows: Any[] }) {
  return (
    <div style={{ overflow: 'auto', border: `1px solid ${C.border}`, borderRadius: 6 }}>
      <div style={{ ...lab, padding: '8px 10px' }}>TO BUY OR TAKE FROM STOCK</div>
      <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
        <thead style={{ background: C.surface }}>
          <tr>
            <Th>GOODS/SERVICE</Th>
            <Th>TYPE</Th>
            <Th>TOTAL</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map(b => (
            <tr key={b.item_code}>
              <Td style={{ fontFamily: mono, color: C.text }}>
                {b.item_code}
                <div style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>{itemDisplayName(b)}</div>
              </Td>
              <Td>
                <Badge color={KIND_COLOR[b.kind] || C.muted}>{b.type_code}</Badge>
              </Td>
              <Td style={{ fontFamily: mono, textAlign: 'end', whiteSpace: 'nowrap' }}>
                {fmt(b.qty)} {b.uom}
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** How much of everything is needed for a quantity on a date. */
export function RecipeLevels({ m }: { m: RecipeModel }) {
  const { ex, exQty, setExQty, exDate, setExDate, explode } = m
  return (
    <div style={{ marginTop: 16, borderTop: `1px solid ${C.border}`, paddingTop: 12 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div style={{ ...lab, alignSelf: 'center' }}>ALL LEVELS</div>
        <Field label="QTY TO MAKE">
          <Input value={exQty} inputMode="decimal" onChange={e => setExQty(e.target.value)} style={{ width: 110 }} />
        </Field>
        <Field label="ON DATE">
          <Input type="date" value={exDate} onChange={e => setExDate(e.target.value)} />
        </Field>
        <div style={{ marginBottom: 12 }}>
          <Btn small onClick={explode}>
            SHOW ALL LEVELS
          </Btn>
        </div>
      </div>
      {ex && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,1fr)', gap: 16 }}>
          <LevelsTable rows={ex.rows} />
          <BuyTable rows={ex.buy} />
        </div>
      )}
    </div>
  )
}
