import { fmtDate, isUnderway, journeySteps, type Ship } from '../../lib/mapLib'
import { statusOf } from '../../lib/shipCard'
import { statusLook } from '../../lib/statuses'
import { CarrierLink, carrierWord } from './parts'

const Dot = ({ color, done, cur }: { color: string; done: boolean; cur: boolean }) => (
  <span
    style={{
      ...(cur
        ? { width: 14, height: 14, marginTop: 1, boxShadow: `0 0 0 4px ${color}33` }
        : { width: 10, height: 10, marginTop: 3, boxShadow: 'none' }),
      borderRadius: '50%',
      background: done || cur ? color : 'transparent',
      border: `2px solid ${color}`,
      flexShrink: 0,
    }}
  />
)

const Since = ({ s }: { s: Ship }) => (
  <div style={{ fontSize: 11, color: 'var(--byk-sub)' }}>
    <span>Since</span> <span translate="no">{fmtDate(s.status_at)}</span>
    {s.place ? <span> · {s.place}</span> : null}
  </div>
)

/** A truck at the border stands there: there is no truck to fly to on the globe */
const hasCarrier = (s: Ship, cur: boolean) => !!s.carrier_name && (!cur || isUnderway(s))

/** Vessel or truck before its name; Truck 4342 is a name that says already what it is */
function CarrierWord({ s }: { s: Ship }) {
  const word = carrierWord(s)
  if (s.carrier_name?.toLowerCase().startsWith(word.toLowerCase())) return null
  return (
    <>
      <span>{word}</span>{' '}
    </>
  )
}

type StepProps = { k: string; s: Ship; onCarrier: (key: string) => void; done: boolean; cur: boolean; last: boolean }
function Step({ k, s, onCarrier, done, cur, last }: StepProps) {
  const line = done ? '#22C55E' : 'var(--byk-border)'
  return (
    <div style={{ display: 'flex', gap: 10, minHeight: 34 }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 16 }}>
        <Dot color={cur ? statusOf(s).color : line} {...{ done, cur }} />
        {!last && <span style={{ flex: 1, width: 2, background: line, margin: '2px 0' }} />}
      </div>
      <div style={{ paddingBottom: 8, minWidth: 0 }}>
        <div
          style={{
            fontSize: 12,
            fontWeight: cur ? 800 : 600,
            color: done || cur ? 'var(--byk-text)' : 'var(--byk-sub)',
          }}
        >
          {statusLook(k, s.mode).label}
        </div>
        {cur && <Since s={s} />}
        {k === 'IN_TRANSIT' && hasCarrier(s, cur) && (
          <CarrierLink s={s} size={11} onCarrier={onCarrier}>
            <CarrierWord s={s} />
          </CarrierLink>
        )}
      </div>
    </div>
  )
}

/** The steps of the journey: done, current and still to come */
export function ShipJourney({ s, onCarrier }: { s: Ship; onCarrier: (key: string) => void }) {
  const steps = journeySteps(s)
  const at = steps.indexOf(s.status)
  return (
    <div>
      {steps.map((k, i) => (
        <Step key={k} {...{ k, s, onCarrier }} done={i < at} cur={i === at} last={i === steps.length - 1} />
      ))}
    </div>
  )
}
