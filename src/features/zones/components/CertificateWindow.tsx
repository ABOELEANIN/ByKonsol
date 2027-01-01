import { useMemo } from 'react'
import { GoodsSearch, nameOf } from '@/features/customs/goods'
import { createClient } from '@/infra/supabase/client'
import { Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { grid, Hint, num, Table, Value, Word } from '@/shared/ui/register'
import type { Zones } from '../hooks/useZones'
import {
  amount,
  partValue,
  qty,
  withPart,
  ZONES,
  type CertificateForm,
  type Home,
  type Lot,
  type PartForm,
} from '../lib/zones'
import { FormWindow } from './parts'
import { TaxRows } from './Taxes'

type Text = Exclude<keyof CertificateForm, 'lines' | 'taxes'>
type Set = (part: Partial<CertificateForm>) => void

function Head({ f, set }: { f: CertificateForm; set: Set }) {
  const db = useMemo(() => createClient(), [])
  const box = (key: Text, max: number, type?: string) => (
    <Input
      type={type}
      min={type === 'number' ? 0 : undefined}
      step={type === 'number' ? 'any' : undefined}
      value={f[key]}
      maxLength={type ? undefined : max}
      onChange={e => set({ [key]: e.target.value })}
    />
  )
  return (
    <div style={grid}>
      <Field label="CERTIFICATE NUMBER">
        <Input
          value={f.certificate_no}
          maxLength={60}
          placeholder="Empty = the next number"
          onChange={e => set({ certificate_no: e.target.value })}
        />
      </Field>
      <Field label="ZONE">
        <Select value={f.regime} onChange={regime => set({ regime, lines: [] })} options={ZONES} />
      </Field>
      <Field label="PRODUCT" required>
        <GoodsSearch
          rpc="fn_bom_item_search"
          supabase={db}
          value={f.item_code}
          placeholder="Code or name"
          keyOf={h => h.item_code}
          render={h => `${h.item_code} · ${nameOf(h)}`}
          onPick={h => set({ item_code: h.item_code })}
          onType={() => set({ item_code: '' })}
        />
      </Field>
      <Field label="QUANTITY" required>
        {box('quantity', 0, 'number')}
      </Field>
      <Field label="MADE ON">{box('made_on', 0, 'date')}</Field>
      <Field label="PRODUCTION ORDER">{box('production_ref', 100)}</Field>
      <Field label="CURRENCY">{box('currency', 3)}</Field>
      <Field label="MANUFACTURING COST">{box('manufacturing_cost', 0, 'number')}</Field>
      <Field label="OPERATING COST">{box('operating_cost', 0, 'number')}</Field>
      <Field label="SELLING PRICE">{box('selling_price', 0, 'number')}</Field>
      <Field label="VALUE IN THE BOOKS">{box('stock_value', 0, 'number')}</Field>
      <Field label="DUTY RATE OF THE PRODUCT %">{box('product_rate_pct', 0, 'number')}</Field>
      <Field label="NOTE">{box('note', 2000)}</Field>
    </div>
  )
}

type PartProps = { p: PartForm; lots: Lot[]; set: (part: Partial<PartForm> | null) => void }

/** A foreign part is a lot in custody: its value and duty rate come from the import, and are only shown here */
function PartRow({ p, lots, set }: PartProps) {
  const foreign = p.kind === 'FOREIGN'
  const lot = lots.find(l => l.lot_no === p.lot_no && l.item_code === p.item_code)
  const pick = (key: string) => {
    const l = lots.find(x => `${x.item_code}|${x.lot_no}` === key)
    if (l) set({ item_code: l.item_code, lot_no: l.lot_no })
  }
  const mine = p.lot_no ? `${p.item_code}|${p.lot_no}` : ''
  return (
    <tr>
      <Td>
        <Word>{foreign ? 'Foreign' : 'Local'}</Word>
      </Td>
      <Td>
        {foreign ? (
          <Select
            value={mine}
            onChange={pick}
            placeholder="Choose a lot"
            options={[
              // a lot that is used up since stays shown on the certificate that names it
              ...(mine && !lot ? [{ value: mine, label: `${p.item_code} · ${p.lot_no}` }] : []),
              ...lots.map(l => ({
                value: `${l.item_code}|${l.lot_no}`,
                label: `${l.item_code} · ${l.lot_no} · ${qty(l.left)} ${l.uom || ''}`,
              })),
            ]}
          />
        ) : (
          <Input
            aria-label="Local part"
            value={p.item_code}
            maxLength={60}
            onChange={e => set({ item_code: e.target.value })}
          />
        )}
      </Td>
      <Td>
        <Input
          aria-label="Quantity of the part"
          type="number"
          min={0}
          step="any"
          value={p.quantity}
          onChange={e => set({ quantity: e.target.value })}
          style={{ width: 110 }}
        />
      </Td>
      <Td style={num}>
        {foreign ? (
          <Value>{amount(partValue(lot, p.quantity))}</Value>
        ) : (
          <Input
            aria-label="Value of the part"
            type="number"
            min={0}
            step="any"
            value={p.value}
            onChange={e => set({ value: e.target.value })}
            style={{ width: 120 }}
          />
        )}
      </Td>
      <Td style={num}>
        <Value>{foreign ? amount(lot?.rate_pct) : ''}</Value>
      </Td>
      <Td>
        <Btn small variant="ghost" color={C.red} onClick={() => set(null)}>
          REMOVE
        </Btn>
      </Td>
    </tr>
  )
}

export function CertificateWindow({ m, home }: { m: Zones; home: Home }) {
  const { row: f, change, close } = m.certificate
  if (!f) return null
  const lots = home.lots.filter(l => l.regime === f.regime)
  const setPart = (id: number, part: Partial<PartForm> | null) =>
    change(x => ({
      ...x,
      lines: part ? x.lines.map(l => (l.id === id ? { ...l, ...part } : l)) : x.lines.filter(l => l.id !== id),
    }))
  return (
    <FormWindow
      title={f.id ? 'EDIT CERTIFICATE' : 'NEW CERTIFICATE'}
      busy={m.busy}
      close={close}
      save={() => m.saveCertificate(f)}
    >
      <Head f={f} set={part => change(x => ({ ...x, ...part }))} />
      <Hint>
        Parts, costs, price and value in the books are kept apart. Which of them customs uses is decided by the
        valuation rule of the zone, not here.
      </Hint>
      <div style={{ display: 'flex', gap: 8, margin: '10px 0' }}>
        <Btn small variant="ghost" disabled={!lots.length} onClick={() => change(x => withPart(x, 'FOREIGN'))}>
          + FOREIGN PART
        </Btn>
        <Btn small variant="ghost" onClick={() => change(x => withPart(x, 'LOCAL'))}>
          + LOCAL PART
        </Btn>
      </div>
      {!lots.length && <Hint>There are no goods in custody in this zone.</Hint>}
      {f.lines.length === 0 ? (
        <Empty>No parts yet.</Empty>
      ) : (
        <Table heads={['ORIGIN', 'PART', 'QUANTITY', 'VALUE', 'DUTY %', '']}>
          {f.lines.map(p => (
            <PartRow key={p.id} p={p} lots={lots} set={part => setPart(p.id, part)} />
          ))}
        </Table>
      )}
      <TaxRows taxes={f.taxes} change={taxes => change(x => ({ ...x, taxes }))} />
    </FormWindow>
  )
}
