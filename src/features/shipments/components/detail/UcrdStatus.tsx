'use client'
// How far the UCRD number of an export is, and when the booking has to be requested again (docs/adr/0100).
import { createClient } from '@/infra/supabase/client'
import { dayText } from '@/shared/lib/when'
import { Btn } from '@/shared/ui/kit'
import { saveUcrdStatus } from '../../data/shipments'
import type { Journey, Ucrd } from '../../lib/journey'
import { useChange } from './bookingPapers'
import { Wrong } from './journeyParts'
import { font } from './look'

const SAYS = {
  REQUESTED: 'The UCRD number is requested.',
  WAITS_APPROVAL: 'The UCRD number waits for the approval of an authority.',
  ISSUED: 'The UCRD number is issued.',
  CANCELLED: 'The UCRD number was cancelled. Enter the new one.',
}
const line = { fontFamily: font, fontSize: 13, margin: '8px 0' }
const AMBER = '#F97316'

type Props = { id: string; of: Ucrd; asked: boolean; may: boolean; onDone: (now: Journey) => void }
export function UcrdStatus({ id, of, asked, may, onDone }: Props) {
  const c = useChange<Journey>(onDone)
  const to = (status: string) => c.run(saveUcrdStatus(createClient(), { p_shipment: id, p_status: status }))
  const steps = of.no
    ? ([['CANCELLED', 'THE UCRD NUMBER IS CANCELLED']] as const)
    : ([
        ['REQUESTED', 'THE UCRD NUMBER IS REQUESTED'],
        ['WAITS_APPROVAL', 'IT WAITS FOR AN APPROVAL'],
      ] as const)
  return (
    <>
      {of.status && (
        <div role="status" style={{ ...line, color: 'var(--byk-dim)' }}>
          {SAYS[of.status]} {of.status_on && <span translate="no">{dayText(of.status_on)}</span>}
        </div>
      )}
      {of.tax && (
        <div style={{ ...line, color: 'var(--byk-dim)' }}>
          <span>Tax number of the exporter on the booking request:</span> <span translate="no">{of.tax}</span>
        </div>
      )}
      {of.again && (
        <div role="alert" style={{ ...line, color: AMBER }}>
          The UCRD number or the tax number changed after the booking was requested. Request the booking again.
        </div>
      )}
      {asked && !of.again && may && (
        <div style={{ ...line, color: AMBER }}>
          The booking is already requested. After a change of this number the carrier needs a new request.
        </div>
      )}
      <Wrong text={c.why} />
      {may && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          {steps
            .filter(([code]) => code !== of.status)
            .map(([code, words]) => (
              <Btn key={code} small variant="ghost" disabled={c.busy} onClick={() => to(code)}>
                {words}
              </Btn>
            ))}
        </div>
      )}
    </>
  )
}
