'use client'
import { todayIso } from '@/shared/lib/format'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { isVehicle } from '@/shared/lib/vehicles'
import { VehicleName } from '@/shared/ui/VehicleName'
import { LoadSign } from '@/shared/ui/LoadSign'
import { equipmentName } from '@/shared/lib/equipment'
import { key, perName, PLACES, priceKey, pricesOf, type MyTender, type QuoteForm } from '../../lib/quote'
import { box, Field, grid } from '../detail/fields'
import { head } from '../detail/Tick'
import { dim, nameOf } from '../detail/TenderRates'

type Props = { request: MyTender; form: QuoteForm; set: (key: string, value: string) => void }

/** What counts for the whole quote */
export function QuoteHead({ form, set }: Omit<Props, 'request'>) {
  return (
    <div className="byk-kpi" style={grid}>
      <Field label="YOUR QUOTE REFERENCE *">
        <input style={box} maxLength={60} value={form.ref ?? ''} onChange={e => set('ref', e.target.value)} />
      </Field>
      <Field label="CURRENCY *">
        <CurrencySelect style={box} value={form.currency ?? ''} onChange={v => set('currency', v)} />
      </Field>
      <Field label="QUOTE VALID UNTIL *">
        <input
          type="date"
          style={box}
          min={todayIso()}
          value={form.until ?? ''}
          onChange={e => set('until', e.target.value)}
        />
      </Field>
    </div>
  )
}

function Prices({ request: r, form, set, place }: Props & { place: number }) {
  return pricesOf(r).map(({ service, type }) => {
    const k = key(place, priceKey(service.item, type?.code))
    return (
      <Field key={k} label="">
        <span style={{ ...dim, minHeight: 32 }}>
          {type && <LoadSign load={type.code} />}{' '}
          <span translate="no">{[nameOf(service), type?.code].filter(Boolean).join(' · ')}</span> <span>*</span>
          {type && (
            <span style={{ display: 'block' }}>
              {isVehicle(type.code) ? (
                <VehicleName code={type.code} />
              ) : (
                equipmentName(type.code) || perName(type.basis)
              )}
            </span>
          )}
        </span>
        <input
          type="number"
          min={0}
          step="0.01"
          style={box}
          value={form[k] ?? ''}
          onChange={e => set(k, e.target.value)}
        />
      </Field>
    )
  })
}

type OfferProps = Props & { place: number }
/** One carrier: when it leaves, how long it takes, and every price */
function OfferBoxes({ request: r, form, set, place }: OfferProps) {
  const at = (what: string) => key(place, what)
  const taken = PLACES.filter(n => n !== place).map(n => form[key(n, 'carrier')])
  const chosen = form[at('carrier')] ?? ''
  const days = (what: string, label: string) => (
    <Field label={label}>
      <input
        type="number"
        min={0}
        max={365}
        style={box}
        value={form[at(what)] ?? ''}
        onChange={e => set(at(what), e.target.value)}
      />
    </Field>
  )
  return (
    <div role="group" aria-label={`CARRIER ${place + 1}`} style={{ marginTop: 22 }}>
      <div style={head}>{`CARRIER ${place + 1}`}</div>
      <div className="byk-kpi" style={grid}>
        <Field label={place ? 'CARRIER' : 'CARRIER *'}>
          <select className="byk-input" style={box} value={chosen} onChange={e => set(at('carrier'), e.target.value)}>
            <option value="">—</option>
            {r.carriers
              .filter(c => !taken.includes(c.id))
              .map(c => (
                <option key={c.id} value={c.id} translate="no">
                  {c.name}
                </option>
              ))}
          </select>
        </Field>
        {chosen && (
          <>
            <Field label="DEPARTURE DATE *">
              <input
                type="date"
                style={box}
                min={todayIso()}
                value={form[at('departs')] ?? ''}
                onChange={e => set(at('departs'), e.target.value)}
              />
            </Field>
            {days('days', 'TRANSIT DAYS *')}
            {r.abroad && days('free', 'FREE DAYS AT THE PORT OF DISCHARGE *')}
            <Prices request={r} form={form} set={set} place={place} />
          </>
        )}
      </div>
    </div>
  )
}

/** The next carrier opens once the one before it is chosen */
export function CarrierBoxes(props: Props) {
  const open = PLACES.filter(n => n < props.request.carriers.length && (!n || props.form[key(n - 1, 'carrier')]))
  return open.map(n => <OfferBoxes key={n} {...props} place={n} />)
}
