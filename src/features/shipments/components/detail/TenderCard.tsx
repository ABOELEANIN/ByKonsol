'use client'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { createTender, saveRates } from '../../data/shipments'
import {
  itemsOf,
  providersOf,
  rateForm,
  standing,
  tenderForm,
  toTender,
  type RateForm,
  type ShipmentTender,
  type TenderForm,
} from '../../lib/tender'
import { EditCard, PlanFrame } from './EditCard'
import { NewTender, Tenders } from './Tenders'
import { RateChoice, Rates, Said } from './TenderRates'

type Answer = { data: unknown; error: { message: string; code?: string } | null }

/**
 * THE TENDER, the third part of THE PLAN: the Logistics team uses a contract or tariff for each service or asks for a
 * spot quote. The spot quotes go into tenders, each with its number, to up to five service providers; the requests, the
 * preferred carriers and the comparison of the quotes stand under their tender number.
 */
export default function TenderCard({ shipmentId, tender }: { shipmentId: string; tender: ShipmentTender }) {
  // both parts show the same record: what one saves the other must know
  const [now, setNow] = useState(tender)
  const kept = async (answer: PromiseLike<Answer>) => {
    const got = await answer
    if (!got.error) setNow(got.data as ShipmentTender)
    return got
  }
  const left = toTender(now)
  return (
    <PlanFrame id="shipment-tender" title="THE TENDER" icon="the-tender">
      <EditCard<ShipmentTender, RateForm>
        part
        id="shipment-rates"
        title="CONTRACT, TARIFF OR SPOT QUOTE"
        note="Step 2, done by the Logistics team: use a contract or tariff, or ask for a spot quote. The choice counts for this shipment only, the contract does not change."
        first={tender}
        may={now.may && now.services.length > 0}
        open={() => (now.services.some(s => !s.way) ? 'CHOOSE THE RATES' : 'CHANGE THE RATES')}
        formOf={() => rateForm(now)}
        view={() => (
          <>
            <Said text={standing(now)} />
            <Rates services={now.services} />
          </>
        )}
        boxes={(form, set) => <RateChoice services={now.services} form={form} set={set} />}
        save={f => kept(saveRates(createClient(), { p_shipment: shipmentId, p: f }))}
      />
      {(left.length > 0 || now.tenders.length > 0) && (
        <EditCard<ShipmentTender, TenderForm>
          part
          id="shipment-tenders"
          title="TENDER NUMBERS"
          note="Up to 5 service providers can be selected for a tender. Only those that work with the mode of transport of this shipment are listed."
          first={tender}
          may={now.may && left.length > 0}
          open={() => 'CREATE A TENDER'}
          formOf={() => tenderForm(now)}
          view={() => <Tenders shipmentId={shipmentId} tender={now} onChange={setNow} />}
          boxes={(form, set) => <NewTender services={left} providers={now.providers} form={form} set={set} />}
          save={f =>
            kept(
              createTender(createClient(), {
                ...{ p_shipment: shipmentId, p_items: itemsOf(f), p_providers: providersOf(f) },
              }),
            )
          }
        />
      )}
    </PlanFrame>
  )
}
