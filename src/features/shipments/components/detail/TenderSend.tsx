'use client'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { whyNot } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/kit'
import { isVehicle, takesVehicles } from '@/shared/lib/vehicles'
import { EquipmentCode } from '@/shared/ui/VehicleName'
import { VehiclePick } from '@/shared/ui/VehiclePick'
import { LoadSign } from '@/shared/ui/LoadSign'
import { mailTender, sendTender } from '../../data/shipments'
import { equipmentName } from '@/shared/lib/equipment'
import { perName } from '../../lib/quote'
import {
  carriersOf,
  HOURS,
  MOST_CARRIERS,
  sendForm,
  typesOf,
  withMail,
  type SendForm,
  type ShipmentTender,
  type Tender,
} from '../../lib/tender'
import { dim, Said } from './TenderRates'
import { head, Tick } from './Tick'

type PartProps = { form: SendForm; set: (key: string, value: string) => void }

/** The two paths: the Logistics team selects the carriers, or each service provider does */
function CarrierChoice({ form, set, carriers }: PartProps & { carriers: ShipmentTender['carriers'] }) {
  const own = form.choice === 'LOGISTICS'
  const full = carriersOf(form).length >= MOST_CARRIERS
  return (
    <div role="group" aria-label="PREFERRED CARRIERS">
      <div style={head}>PREFERRED CARRIERS</div>
      <Tick one="tender-carriers" on={own} set={() => set('choice', 'LOGISTICS')}>
        We select up to 3 preferred carriers
      </Tick>
      <Tick one="tender-carriers" on={!own} set={() => set('choice', 'PROVIDER')}>
        The service provider selects up to 3 of the approved carriers
      </Tick>
      {!carriers.length && (
        <Said text="No carrier (2PL) is approved for this mode of transport yet. Approve one in External Organizations." />
      )}
      {own &&
        carriers.map(c => (
          <Tick
            key={c.id}
            on={!!form['c:' + c.id]}
            off={full && !form['c:' + c.id]}
            set={on => set('c:' + c.id, on ? 'Y' : '')}
          >
            <span translate="no">{c.name}</span>
          </Tick>
        ))}
    </div>
  )
}

type EquipmentProps = PartProps & { types: ShipmentTender['types']; mode: string | null }
function Equipment({ form, set, types, mode }: EquipmentProps) {
  return (
    <div role="group" aria-label="EQUIPMENT TYPES">
      <div style={head}>EQUIPMENT TYPES</div>
      {types.map(e => (
        <Tick key={e.code} on={!!form['e:' + e.code]} set={on => set('e:' + e.code, on ? 'Y' : '')}>
          <LoadSign load={e.code} />{' '}
          <span translate="no" style={{ fontWeight: 600 }}>
            {e.code}
          </span>{' '}
          <span style={dim}>{equipmentName(e.code) || perName(e.basis)}</span>
        </Tick>
      ))}
      {typesOf(form)
        .filter(isVehicle)
        .map(code => (
          <Tick key={code} on set={() => set('e:' + code, '')}>
            <LoadSign load={code} /> <EquipmentCode code={code} />
          </Tick>
        ))}
      {takesVehicles(mode) && <VehiclePick mode={mode ?? undefined} pick={code => set('e:' + code, 'Y')} />}
    </div>
  )
}

function Hours({ form, set }: PartProps) {
  return (
    <div role="group" aria-label="TIME TO RESPOND (SLA)">
      <div style={head}>TIME TO RESPOND (SLA)</div>
      {HOURS.map(h => (
        <Tick key={h} one="tender-hours" on={form.hours === String(h)} set={() => set('hours', String(h))}>
          {`${h} hours`}
        </Tick>
      ))}
    </div>
  )
}

type Props = { shipmentId: string; all: ShipmentTender; tender: Tender; onSent: (now: ShipmentTender) => void }
/** The request for a spot quote: who selects the carriers, what the freight is asked for, and the time to respond */
export function SendTender({ shipmentId, all, tender, onSent }: Props) {
  const [form, setForm] = useState<SendForm | null>(null)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  if (!form)
    return (
      <div style={{ marginTop: 10 }}>
        <Btn small onClick={() => setForm(sendForm(all, tender))}>
          SEND THE REQUEST FOR A SPOT QUOTE
        </Btn>
      </div>
    )
  const send = async () => {
    setBusy(true)
    const { data, error } = await sendTender(createClient(), {
      ...{ p_shipment: shipmentId, p_tender: tender.id, p_choice: form.choice ?? '', p_carriers: carriersOf(form) },
      ...{ p_hours: Number(form.hours), p_types: typesOf(form) },
    })
    const refused = whyNot({ error })
    if (refused) {
      setWhy(errorText(error) || refused)
      setBusy(false)
      return
    }
    // the request stands in the portal now; the e-mail is on top of that
    const mailed = await mailTender(shipmentId, tender.id)
    onSent(withMail(data as ShipmentTender, tender.id, mailed))
  }
  const part = { form, set: (k: string, v: string) => setForm(f => f && { ...f, [k]: v }) }
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '18px 24px' }}>
        <CarrierChoice {...part} carriers={all.carriers} />
        {tender.freight && <Equipment {...part} types={all.types} mode={all.mot} />}
        <Hours {...part} />
      </div>
      {why && (
        <div role="alert" style={{ ...dim, color: '#EF4444', marginTop: 10 }}>
          {why}
        </div>
      )}
      <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
        <Btn small disabled={busy} onClick={send}>
          {busy ? 'SENDING…' : 'SEND TO THE SERVICE PROVIDERS'}
        </Btn>
        <Btn small variant="ghost" disabled={busy} onClick={() => setForm(null)}>
          CANCEL
        </Btn>
      </div>
    </div>
  )
}
