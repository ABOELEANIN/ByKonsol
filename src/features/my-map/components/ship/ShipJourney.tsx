import { fmtDate, journeySteps, STATUS, type Ship } from '../../lib/mapLib'
import { statusOf } from '../../lib/shipCard'
import { CarrierLink, carrierWord } from './parts'

/** The steps of the journey: done, current and still to come */
export function ShipJourney({ s, onCarrier }: { s: Ship; onCarrier: (key: string) => void }) {
  const st = statusOf(s)
  const steps = journeySteps(s)
  const at = steps.indexOf(s.status)
  return (
    <div>
      {steps.map((k, i) => {
        const done = at >= 0 && i < at,
          cur = i === at
        const c = cur ? st.color : done ? '#22C55E' : 'var(--byk-border)'
        return (
          <div key={k} style={{ display: 'flex', gap: 10, minHeight: 34 }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 16 }}>
              <span
                style={{
                  width: cur ? 14 : 10,
                  height: cur ? 14 : 10,
                  marginTop: cur ? 1 : 3,
                  borderRadius: '50%',
                  background: done || cur ? c : 'transparent',
                  border: `2px solid ${c}`,
                  boxShadow: cur ? `0 0 0 4px ${st.color}33` : 'none',
                  flexShrink: 0,
                }}
              />
              {i < steps.length - 1 && (
                <span
                  style={{ flex: 1, width: 2, background: done ? '#22C55E' : 'var(--byk-border)', margin: '2px 0' }}
                />
              )}
            </div>
            <div style={{ paddingBottom: 8, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: cur ? 800 : 600,
                  color: done || cur ? 'var(--byk-text)' : 'var(--byk-sub)',
                }}
              >
                {STATUS[k].label}
              </div>
              {cur && (
                <div style={{ fontSize: 11, color: 'var(--byk-sub)' }}>
                  <span>Since</span> <span translate="no">{fmtDate(s.status_at)}</span>
                  {s.place ? <span> · {s.place}</span> : null}
                </div>
              )}
              {k === 'IN_TRANSIT' && s.carrier_name && (
                <CarrierLink s={s} size={11} onCarrier={onCarrier}>
                  <span>{carrierWord(s)}</span>{' '}
                </CarrierLink>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
