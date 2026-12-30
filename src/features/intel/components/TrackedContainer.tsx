import { Badge, C, Empty, Panel, Td, Th, mono } from '@/shared/ui/kit'
import { momentText } from '@/shared/lib/when'
import type { Tracked } from '../lib/connectors/panvayaTracking'

type Stop = Tracked['stops'][number]
type BoxEvent = Tracked['events'][number]
type Place = Stop['place']

/** The codes of the shipping industry (DCSA) in words */
const EVENTS = new Map([
  ['ARRI', 'Arrived'],
  ['DEPA', 'Departed'],
  ['LOAD', 'Loaded'],
  ['DISC', 'Unloaded'],
  ['GTIN', 'Entered the terminal'],
  ['GTOT', 'Left the terminal'],
  ['STUF', 'Container packed'],
  ['STRP', 'Container unpacked'],
  ['PICK', 'Picked up'],
  ['DROP', 'Dropped off'],
  ['AVPU', 'Ready for pick-up'],
  ['AVDO', 'Ready for drop-off'],
  ['INSP', 'Inspected'],
  ['CUSS', 'Chosen by customs for a scan'],
  ['CUSI', 'Customs inspection'],
  ['CUSR', 'Released by customs'],
  ['CROS', 'Crossed a border'],
  ['RSEA', 'New seal'],
  ['RMVD', 'Removed'],
])

/** The time at the place itself; UTC when its time zone is not known */
function timeAt(time: string | null, place: Place | null) {
  if (!time) return ''
  const how = { dateStyle: 'medium', timeStyle: 'short' } as const
  try {
    return place?.timezone
      ? momentText(time, 'en-GB', { ...how, timeZone: place.timezone })
      : `${momentText(time, 'en-GB', { ...how, timeZone: 'UTC' })} UTC`
  } catch {
    return time
  }
}
const placeName = (p: Place | null) => [p?.name, p?.code ?? p?.country].filter(Boolean).join(' · ')

const Sure = ({ yes }: { yes: boolean }) =>
  yes ? <Badge color={C.green}>CONFIRMED</Badge> : <Badge color="#FBBF24">EXPECTED</Badge>

const Moment = ({ label, time, sure, place }: { label: string; time: string | null; sure: boolean; place: Place }) =>
  time ? (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 11, color: C.muted }}>{label}</div>
      <div style={{ fontFamily: mono, fontSize: 14, margin: '2px 0 4px' }}>{timeAt(time, place)}</div>
      <Sure yes={sure} />
    </div>
  ) : null

const StopCard = ({ stop }: { stop: Stop }) => (
  <div style={{ border: `1px solid ${C.border}`, borderRadius: 6, padding: 12 }}>
    <div style={{ fontSize: 11, color: C.muted }}>{stop.role}</div>
    <div style={{ fontSize: 15 }}>{placeName(stop.place)}</div>
    <Moment label="ARRIVAL" time={stop.arrival} sure={stop.arrived} place={stop.place} />
    <Moment label="DEPARTURE" time={stop.departure} sure={stop.departed} place={stop.place} />
  </div>
)

function Position({ box }: { box: Tracked }) {
  const p = box.position
  if (!p) return null
  const at = `${p.lat.toFixed(3)}, ${p.lon.toFixed(3)}`
  return (
    <div style={{ marginTop: 12, fontSize: 13, lineHeight: 1.6 }}>
      <a
        href={`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=5/${p.lat}/${p.lon}`}
        target="_blank"
        rel="noreferrer"
        style={{ color: C.blue }}
      >
        {at}
      </a>{' '}
      <Badge>{p.estimated ? 'ESTIMATED POSITION' : 'REPORTED BY THE SHIP'}</Badge>
      {box.miles_to_go != null && (
        <div>{`${Math.round(box.miles_to_go).toLocaleString('en-GB')} nautical miles to go`}</div>
      )}
      {p.seen_at && <div style={{ color: C.muted }}>{timeAt(p.seen_at, null)}</div>}
    </div>
  )
}

const EventRow = ({ e }: { e: BoxEvent }) => (
  <tr>
    <Td>{timeAt(e.time, e.place)}</Td>
    <Td>{EVENTS.get(e.code ?? '') ?? e.name}</Td>
    <Td>{placeName(e.place)}</Td>
    <Td>{[e.vessel, e.voyage].filter(Boolean).join(' · ')}</Td>
    <Td>
      <Sure yes={e.actual} />
    </Td>
  </tr>
)

/** One container: its stops, the last known position and everything the shipping line reported */
export const TrackedContainer = ({ box }: { box: Tracked }) => (
  <section aria-label={box.container} style={{ marginTop: 16 }}>
    <Panel>
      <div>
        <div style={{ padding: 16 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginBottom: 12 }}>
            <span style={{ fontFamily: mono, fontSize: 20 }}>{box.container}</span>
            {box.delivered ? <Badge color={C.green}>DELIVERED</Badge> : <Badge color={C.blue}>ON THE WAY</Badge>}
            <span style={{ fontSize: 13, color: C.muted }}>
              {[box.line, box.equipment].filter(Boolean).join(' · ')}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            {box.stops.map(s => (
              <StopCard key={s.role} stop={s} />
            ))}
          </div>
          <Position box={box} />
        </div>
        {box.events.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <Th>LOCAL TIME</Th>
                  <Th>EVENT</Th>
                  <Th>PLACE</Th>
                  <Th>VESSEL</Th>
                  <Th>STATUS</Th>
                </tr>
              </thead>
              <tbody>
                {box.events.map((e, i) => (
                  <EventRow key={i} e={e} />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>THE SHIPPING LINE REPORTED NO EVENTS YET</Empty>
        )}
      </div>
    </Panel>
  </section>
)
