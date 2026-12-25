import { cellIn, ItemCell } from '@/features/orders/parts'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { Btn, C, Field, Input } from '@/shared/ui/kit'
import { grid, RecordWindow } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useRequests'
import { newLine, type LineForm, type RequestForm } from '../lib/requests'

function Line({
  m,
  l,
  set,
  remove,
}: {
  m: Loaded
  l: LineForm
  set: (part: Partial<LineForm>) => void
  remove?: () => void
}) {
  return (
    <div style={{ ...grid, border: `1px solid ${C.border}`, borderRadius: 8, padding: 12 }}>
      <Field label="GOODS/SERVICE CODE" required>
        <ItemCell
          kind="PO"
          company={m.home.organization}
          uoms={m.uoms}
          line={{
            ...{ item_code: l.item_code, uom: l.uom, hs_code: '' },
            ...{ description_en: l.description, description_ar: '' },
          }}
          onPatch={p =>
            set({
              item_code: p.item_code ?? l.item_code,
              uom: p.uom ?? l.uom,
              description: p.description_en ?? p.description_ar ?? l.description,
            })
          }
          style={cellIn}
        />
      </Field>
      <Field label="DESCRIPTION">
        <Input value={l.description} maxLength={500} onChange={e => set({ description: e.target.value })} />
      </Field>
      <Field label="QUANTITY" required>
        <Input type="number" min={0} step="any" value={l.qty} onChange={e => set({ qty: e.target.value })} />
      </Field>
      <Field label="UOM" required>
        <select aria-label="UOM" value={l.uom} onChange={e => set({ uom: e.target.value })} style={cellIn}>
          <option value="">—</option>
          {m.uoms.map(u => (
            <option key={u.code} value={u.code}>
              {u.code}
            </option>
          ))}
        </select>
      </Field>
      <Field label="EXPECTED PRICE FOR ONE">
        <Input
          type="number"
          min={0}
          step="any"
          value={l.price_guess}
          onChange={e => set({ price_guess: e.target.value })}
        />
      </Field>
      {remove && (
        <div style={{ alignSelf: 'end' }}>
          <Btn small variant="ghost" color={C.red} onClick={remove}>
            REMOVE LINE
          </Btn>
        </div>
      )}
    </div>
  )
}

export function RequestWindow({ m }: { m: Loaded }) {
  const { row: f, change, close } = m.request
  if (!f) return null
  const set = (part: Partial<RequestForm>) => change(x => ({ ...x, ...part }))
  const setLine = (at: number, part: Partial<LineForm>) =>
    change(x => ({ ...x, lines: x.lines.map((l, i) => (i === at ? { ...l, ...part } : l)) }))
  return (
    <RecordWindow
      kicker="PURCHASE REQUESTS"
      title={f.id ? 'EDIT REQUEST' : 'NEW REQUEST'}
      busy={m.busy}
      close={close}
      save={() => m.save(f)}
    >
      <div style={grid}>
        <Field label="WHAT IT IS FOR" required>
          <Input value={f.purpose} maxLength={2000} onChange={e => set({ purpose: e.target.value })} />
        </Field>
        <Field label="NEEDED ON">
          <Input type="date" value={f.needed_on} onChange={e => set({ needed_on: e.target.value })} />
        </Field>
        <Field label="CURRENCY">
          <CurrencySelect style={cellIn} value={f.currency} onChange={currency => set({ currency })} />
        </Field>
      </div>
      {f.lines.map((l, i) => (
        <Line
          key={i}
          m={m}
          l={l}
          set={part => setLine(i, part)}
          remove={f.lines.length > 1 ? () => set({ lines: f.lines.filter((_, at) => at !== i) }) : undefined}
        />
      ))}
      <div>
        <Btn small variant="ghost" onClick={() => set({ lines: [...f.lines, newLine()] })}>
          + ADD GOODS/SERVICE
        </Btn>
      </div>
    </RecordWindow>
  )
}
