'use client'
import { useRouter } from '@/shared/lib/nav'
import { useState } from 'react'
import { Btn } from '@/shared/ui/kit'
import type { Journey } from '../../lib/journey'
import AcidNotNeeded from './AcidNotNeededLater'
import { ShipmentNumber } from './bookingBoxes'
import { AfterBooking } from './bookingPapers'
import { BookingView } from './BookingView'
import { PlanFrame } from './EditCard'
import { JourneyForm, type Doing } from './JourneyForm'
import { DetailsView, Part, RouteView, Standing } from './journeyParts'
import { Said } from './TenderRates'
import { Containers } from './unitBoxes'

/** The customs number that is still missing, as the Logistics team is told */
const lacks = (j: Journey) => {
  if (j.acids?.some(a => !a.no)) return 'Fill in the ACID number before the booking is requested.'
  if (j.authorized && j.authorized !== 'GIVEN')
    return 'Customs has to authorize this shipment before the booking is requested.'
  if (j.ucrd && !j.ucrd.no) return 'Fill in the UCRD number before the booking is requested.'
  return j.ucrd && j.ucrd.tax === null
    ? 'The carrier asks for the tax number of the exporter, 9 digits. Enter it in the profile of the organization first.'
    : null
}

/** What the Logistics team can do now, and the words on its button */
function doingsOf(j: Journey): [Doing, string][] {
  const asks = j.open && !!j.provider && !lacks(j)
  return [
    ...(asks ? [['send', j.booking ? 'REQUEST AGAIN' : 'REQUEST A BOOKING'] satisfies [Doing, string]] : []),
    ...(j.open && j.booking && !j.booking.answered ? [['answer', 'ENTER THE ANSWER'] satisfies [Doing, string]] : []),
    ['edit', 'EDIT'],
  ]
}

function BookingPart({ j }: { j: Journey }) {
  if (j.booking) return <Standing booking={j.booking} of={j} />
  if (!j.open) return null
  if (!j.provider) return <Said text="A booking needs a service provider: this shipment has none yet." />
  return <Said text={lacks(j) ?? 'No booking is requested yet.'} />
}

/** THE JOURNEY, step 4 of every process: the booking with the service provider. My MAP shows the shipment from these dates. */
export default function JourneyCard({ shipmentId, journey }: { shipmentId: string; journey: Journey | null }) {
  const router = useRouter()
  const [j, setJ] = useState(journey)
  const [doing, setDoing] = useState<Doing | null>(null)
  if (!j) return null
  const done = (now?: Journey) => {
    setDoing(null)
    if (!now) return
    setJ(now)
    router.refresh()
  }
  return (
    <PlanFrame id="shipment-journey" title="STEP 4, THE JOURNEY">
      <Part title="ROUTE, FROM THE MOVEMENT">
        <RouteView of={j} />
      </Part>
      <ShipmentNumber {...{ id: shipmentId, of: j, may: j.may && j.running, onDone: done }} />
      {j.acid_exemption && (
        <AcidNotNeeded {...{ id: shipmentId, of: j.acid_exemption, may: j.running, onDone: done }} />
      )}
      <Part title="BOOKING">
        <BookingPart j={j} />
        {doing ? (
          <JourneyForm key={doing} id={shipmentId} journey={j} doing={doing} onDone={done} />
        ) : (
          <BookingView of={j} answered={!!j.booking} />
        )}
      </Part>
      {!doing && <Containers<Journey> {...{ id: shipmentId, of: j, may: j.may, onDone: done }} />}
      {!doing && <AfterBooking<Journey> {...{ id: shipmentId, of: j, may: j.may, logistics: true, onDone: done }} />}
      {doing !== 'edit' && (
        <Part title="AFTER THE GOODS LEFT">
          <DetailsView of={j} keys={['atd', 'ata']} />
        </Part>
      )}
      {j.may && !doing && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          {doingsOf(j).map(([k, words]) => (
            <Btn key={k} variant={k === 'send' && !j.booking ? undefined : 'ghost'} onClick={() => setDoing(k)}>
              {words}
            </Btn>
          ))}
        </div>
      )}
    </PlanFrame>
  )
}
