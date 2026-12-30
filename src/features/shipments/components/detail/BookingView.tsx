'use client'
import { answerKeys, type Journey } from '../../lib/journey'
import { trucksOf, withoutTrucks } from '../../lib/units'
import { LoadingView } from './bookingBoxes'
import { DetailsView } from './journeyParts'
import { UnitsView } from './unitBoxes'

type Of = Pick<Journey, 'fields' | 'now' | 'parties' | 'side' | 'units'>
/** The booking as it stands: what counts for the whole shipment, then a line for each truck */
export function BookingView({ of: whole, answered }: { of: Of; answered: boolean }) {
  const of = withoutTrucks(whole)
  const trucks = trucksOf(of.units)
  return (
    <>
      <DetailsView of={of} keys={[...of.fields.show, ...(answered ? answerKeys(of) : [])]} />
      {trucks.length ? <UnitsView of={of} units={trucks} /> : <LoadingView parties={of.parties} />}
    </>
  )
}
