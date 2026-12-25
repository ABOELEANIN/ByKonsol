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
  STEP_WAYS,
  type Home,
  type Price,
  type PriceForm,
} from '../lib/landed'

const period = (p: Price) => (p.valid_from || p.valid_to ? `${p.valid_from ?? '…'} – ${p.valid_to ?? '…'}` : '—')

/** Other prices from a quantity on, and how they count */
function StepsText({ p }: { p: Price }) {
  if (!p.steps) return null
  return (
    <div style={{ color: C.faint, fontSize: 12 }}>
      {p.steps.map(s => (
        <div key={s.from}>
          <Value>{`≥ ${qty(s.from)}: ${qty(s.price)}`}</Value>
        </div>
      ))}
      <Word>{labelIn(STEP_WAYS, p.step_way)}</Word>
    </div>
  )
}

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
        <StepsText p={p} />
      </Td>
      <Td style={num}>
        <Value>{money(p.minimum)}</Value>
      </Td>
      <Td style={num}>
        <Value>{p.tax_pct === null ? '—' : `${p.tax_pct} %`}</Value>
      </Td>
      <Td>
        <Value>{p.port_code ? `${p.port_role} ${p.port_code}` : '—'}</Value>
      </Td>
      <Td style={num}>
        <Value>{qty(p.free_days)}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{period(p)}</Value>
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
          heads={[
            'CONTRACT',
            'KIND OF COST',
            'PRICE FOR',
            'PRICE',
            'LOWEST AMOUNT',
            'TAX',
            'PORT',
            'FREE DAYS',
            'VALID',
            '',
          ]}
        >
          {home.prices.map(p => (
            <Row key={p.id} m={m} on={home.on} p={p} />
          ))}
        </Table>
      )}
    </Card>
  )
}

type Set = (part: Partial<PriceForm>) => void

/** Other prices from a quantity on */
function PriceSteps({ f, set }: { f: PriceForm; set: Set }) {
  const change = (at: number, part: Partial<PriceForm['steps'][number]>) =>
    set({ steps: f.steps.map((s, i) => (i === at ? { ...s, ...part } : s)) })
  const box = (at: number, key: 'from' | 'price', label: string) => (
    <Input
      type="number"
      min={0}
      step="any"
      aria-label={label}
      placeholder={label}
      value={f.steps[at][key]}
      onChange={e => change(at, { [key]: e.target.value })}
      style={{ width: 160 }}
    />
  )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
      {f.steps.length > 0 && (
        <Field label="HOW THE STEPS COUNT">
          <Select value={f.step_way} onChange={step_way => set({ step_way })} options={STEP_WAYS} />
        </Field>
      )}
      {f.steps.map((_, i) => (
        <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {box(i, 'from', 'From quantity')}
          {box(i, 'price', 'Price')}
          <Btn small variant="ghost" color={C.red} onClick={() => set({ steps: f.steps.filter((_, at) => at !== i) })}>
            REMOVE
          </Btn>
        </div>
      ))}
      {f.steps.length < 10 && (
        <div>
          <Btn small variant="ghost" onClick={() => set({ steps: [...f.steps, { from: '', price: '' }] })}>
            + ADD STEP
          </Btn>
        </div>
      )}
      <Hint>The price above counts until the first step. A step begins at its quantity.</Hint>
    </div>
  )
}

export function PriceWindow({ m, home }: { m: Landed; home: Home }) {
  const { row: f, change, close } = m.price
  if (!f) return null
  const set: Set = part => change(x => ({ ...x, ...part }))
  const number = (key: 'price' | 'minimum' | 'free_days' | 'tax_pct') => (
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
        <Field label="TAX ON TOP (%)">{number('tax_pct')}</Field>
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
      {f.basis !== 'CONSIGNMENT' && <PriceSteps f={f} set={set} />}
      {f.id && f.used && (
        <Hint>
          Costs were worked out with this price. Another price needs a first day after the last goods that came with it:
          it is added as a new price, and the costs until then stay.
        </Hint>
      )}
    </RecordWindow>
  )
}
