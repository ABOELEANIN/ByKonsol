'use client'
import { Btn, C } from '@/shared/ui/kit'
import CompanyColumnsButton, { CompanyCellInput } from '@/features/master-data/companyColumns'
import type { Draft } from '../../lib/orderRules'
import { money, type Line } from '../../lib/ordersShared'
import ItemCell from '../ItemCell'
import { cellIn, num, td, th } from '../orderStyles'
import type { OrdersM } from '../useOrders'
import { NumberCell } from './NumberCell'
import { PartTitle } from './PartTitle'

function LineRow({
  m,
  l,
  set,
  onRemove,
}: {
  m: OrdersM
  l: Line
  set: (part: Partial<Line>) => void
  onRemove?: () => void
}) {
  const { kind, company, uoms, lineCols } = m
  return (
    <tr>
      <td style={{ ...td, width: 60 }}>
        <input
          aria-label="Line number"
          type="number"
          min={1}
          value={l.line_no}
          onChange={e => set({ line_no: parseInt(e.target.value) || 0 })}
          style={{ ...cellIn, width: 56 }}
        />
      </td>
      <td style={td}>
        <ItemCell kind={kind} company={company} line={l} uoms={uoms} onPatch={p => set(p)} style={cellIn} />
      </td>
      <td style={td}>
        <input
          aria-label="Description Arabic"
          dir="rtl"
          lang="ar"
          value={l.description_ar}
          onChange={e => set({ description_ar: e.target.value })}
          style={cellIn}
        />
      </td>
      <td style={td}>
        <input
          aria-label="Description English"
          value={l.description_en}
          onChange={e => set({ description_en: e.target.value })}
          style={cellIn}
        />
      </td>
      <td style={{ ...td, width: 100 }}>
        <select aria-label="UOM" value={l.uom} onChange={e => set({ uom: e.target.value })} style={cellIn}>
          <option value="">—</option>
          {uoms.map(u => (
            <option key={u.code} value={u.code}>
              {u.code}
            </option>
          ))}
        </select>
      </td>
      <td style={{ ...td, width: 110 }}>
        <NumberCell label="Quantity" value={l.qty} onChange={qty => set({ qty })} />
      </td>
      <td style={{ ...td, width: 120 }}>
        <input aria-label="HS code" value={l.hs_code} onChange={e => set({ hs_code: e.target.value })} style={cellIn} />
      </td>
      <td style={{ ...td, width: 130 }}>
        <NumberCell label="Unit price" value={l.unit_price} onChange={unit_price => set({ unit_price })} />
      </td>
      <td style={{ ...td, ...num, width: 120, color: C.text }}>
        {money(Math.round((l.qty || 0) * (l.unit_price || 0) * 100) / 100)}
      </td>
      {lineCols.map(c => (
        <td key={c.col_key} style={{ ...td, minWidth: 130 }}>
          <CompanyCellInput
            col={c}
            value={l.extra?.[c.col_key]}
            style={cellIn}
            over
            onChange={v => set({ extra: { ...(l.extra || {}), [c.col_key]: v } })}
          />
        </td>
      ))}
      <td style={{ ...td, width: 40 }}>
        {onRemove && (
          <button
            type="button"
            aria-label={`Remove line ${l.line_no}`}
            onClick={onRemove}
            style={{
              background: 'transparent',
              border: 'none',
              color: C.red,
              cursor: 'pointer',
              fontSize: 14,
            }}
          >
            ×
          </button>
        )}
      </td>
    </tr>
  )
}

/** The lines of the order in the editor */
export function OrderLines({ m, draft }: { m: OrdersM; draft: Draft }) {
  const { kind, lineCols, reloadLine, setLine, addLine, removeLine } = m
  return (
    <>
      <div style={{ marginTop: 6 }}>
        <PartTitle title="DETAIL">
          <CompanyColumnsButton code={kind + '_LINE'} small onChanged={reloadLine} />
        </PartTitle>
      </div>
      {/* a long order head must not squeeze the lines to nothing */}
      <div style={{ overflowX: 'auto', flexShrink: 0, border: '1px solid var(--byk-border)', borderRadius: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1100 }}>
          <thead>
            <tr>
              {[
                'NO',
                'GOODS/SERVICE CODE *',
                'DESCRIPTION (ARABIC)',
                'DESCRIPTION (ENGLISH)',
                'UOM *',
                'QTY *',
                'HS CODE',
                'UNIT PRICE *',
                'TOTAL',
                ...lineCols.map(c => `${c.label.toUpperCase()}${c.is_required ? ' *' : ''}`),
                '',
              ].map((h, k) => (
                <th key={k} style={th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {draft.lines.map((l, i) => (
              <LineRow
                key={i}
                m={m}
                l={l}
                set={p => setLine(i, p)}
                onRemove={draft.lines.length > 1 ? () => removeLine(i) : undefined}
              />
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <Btn small variant="ghost" color={C.blue} onClick={addLine}>
          + ADD GOODS/SERVICE
        </Btn>
      </div>
    </>
  )
}
