import { Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, num, RecordWindow, Table, Value, Word } from '@/shared/ui/register'
import type { Landed } from '../hooks/useLanded'
import {
  FEET,
  labelIn,
  money,
  PORT_ROLES,
  PRICE_BASES,
  priceForm,
  qty,
  type Home,
  type Price,
  type PriceForm,
} from '../lib/landed'

function Row({ m, on, p }: { m: Landed; on: boolean; p: Price }) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{p.contract}</Value>
      </Td>
      <Td>
        <Value>{p.charge_code}</Value>
      </Td>
      <Td>
        <Word>{labelIn(PRICE_BASES, p.basis)}</Word> <Value>{p.feet ? `${p.feet} ft` : ''}</Value>
      </Td>
      <Td style={{ ...num, color: C.text }}>
        <Value>
          {qty(p.price)} {p.currency ?? '%'}
        </Value>
      </Td>
      <Td style={num}>
        <Value>{money(p.minimum)}</Value>
      </Td>
      <Td>
        <Value>{p.port_code ? `${p.port_role} ${p.port_code}` : '—'}</Value>
      </Td>
      <Td style={num}>
        <Value>{qty(p.free_days)}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{p.valid_from || p.valid_to ? `${p.valid_from ?? '…'} – ${p.valid_to ?? '…'}` : '—'}</Value>
      </Td>
      <Td>
        <div style={{ display: 'flex', gap: 6 }}>
          <Btn small variant="ghost" disabled={!on} onClick={() => m.price.open(priceForm(p))}>
            EDIT
          </Btn>
          <Btn small variant="ghost" disabled={!on || m.busy || !!p.used} onClick={() => m.deletePrice(p.id)}>
            DELETE
          </Btn>
        </div>
      </Td>
    </tr>
  )
}

/** What the contracts charge for freight, clearance, insurance and storage */
export function Prices({ m, home }: { m: Landed; home: Home }) {
  const ready = home.contracts.length > 0 && home.types.length > 0
  return (
    <Card
      title="PRICES OF CONTRACTS"
      right={
        <Btn small disabled={!home.on || !ready} onClick={() => m.price.open(priceForm({}))}>
          + NEW PRICE
        </Btn>
      }
    >
      <div style={{ padding: '10px 16px' }}>
        <Hint>
          A price is worked out for every consignment that came while its contract was valid. Free days and prices of
          demurrage stay in CONTRACTS & TARIFFS.
        </Hint>
        {!ready && <Hint>Add a contract in CONTRACTS & TARIFFS and a kind of cost first.</Hint>}
      </div>
      {home.prices.length === 0 ? (
        <Empty>No prices yet.</Empty>
      ) : (
        <Table
          list="contract-prices"
          heads={['CONTRACT', 'KIND OF COST', 'PRICE FOR', 'PRICE', 'LOWEST AMOUNT', 'PORT', 'FREE DAYS', 'VALID', '']}
        >
          {home.prices.map(p => (
            <Row key={p.id} m={m} on={home.on} p={p} />
          ))}
        </Table>
      )}
    </Card>
  )
}

export function PriceWindow({ m, home }: { m: Landed; home: Home }) {
  const { row: f, change, close } = m.price
  if (!f) return null
  const set = (part: Partial<PriceForm>) => change(x => ({ ...x, ...part }))
  const number = (key: 'price' | 'minimum' | 'free_days') => (
    <Input type="number" min={0} step="any" value={f[key]} onChange={e => set({ [key]: e.target.value })} />
  )
  const daily = f.basis === 'CONTAINER_DAY'
  return (
    <RecordWindow
      kicker="PRICES OF CONTRACTS"
      title={f.id ? 'EDIT PRICE' : 'NEW PRICE'}
      busy={m.busy}
      close={close}
      save={() => m.savePrice(f)}
    >
      <div style={grid}>
        <Field label="CONTRACT" required>
          <Select
            value={f.contract_id}
            placeholder="Choose a contract"
            onChange={contract_id => set({ contract_id })}
            options={home.contracts.map(c => ({ value: c.id, label: `${c.name} · ${c.currency}` }))}
          />
        </Field>
        <Field label="KIND OF COST" required>
          <Select
            value={f.charge_code}
            placeholder="Choose a kind of cost"
            onChange={charge_code => set({ charge_code })}
            options={home.types.map(k => ({ value: k.charge_code, label: `${k.charge_code} · ${k.name}` }))}
          />
        </Field>
        <Field label="PRICE FOR">
          <Select value={f.basis} onChange={basis => set({ basis })} options={PRICE_BASES} />
        </Field>
        <Field label="PRICE" required>
          {number('price')}
        </Field>
        <Field label="LOWEST AMOUNT">{number('minimum')}</Field>
        {(daily || f.basis === 'CONTAINER') && (
          <Field label="SIZE">
            <Select
              value={f.feet}
              onChange={feet => set({ feet })}
              options={[{ value: '', label: 'All sizes' }, ...FEET]}
            />
          </Field>
        )}
        {daily && (
          <Field label="FREE DAYS" required>
            {number('free_days')}
          </Field>
        )}
        <Field label="PORT">
          <Input
            value={f.port_code}
            maxLength={5}
            placeholder="EGALY"
            onChange={e => set({ port_code: e.target.value.toUpperCase() })}
          />
        </Field>
        {f.port_code && (
          <Field label="THIS PORT IS THE">
            <Select value={f.port_role} onChange={port_role => set({ port_role })} options={PORT_ROLES} />
          </Field>
        )}
        <Field label="FIRST DAY">
          <Input type="date" value={f.valid_from} onChange={e => set({ valid_from: e.target.value })} />
        </Field>
        <Field label="LAST DAY">
          <Input type="date" value={f.valid_to} onChange={e => set({ valid_to: e.target.value })} />
        </Field>
      </div>
      {f.id && f.used && (
        <Hint>
          Costs were worked out with this price. Another price needs a first day after the last goods that came with it:
          it is added as a new price, and the costs until then stay.
        </Hint>
      )}
    </RecordWindow>
  )
}
