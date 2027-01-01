// My MAP shipment card: journey progress, ETA countdown, customs & documents, cargo and parties, next step.
import { lazy, Suspense, useState } from 'react'
import { font, type Carrier, type Ship } from '../lib/mapLib'
import { journeyDone, placeNote } from '../lib/shipCard'
import { ShipDates, ShipMarks } from './ship/ShipHead'
import { ShipJourney } from './ship/ShipJourney'
import { ShipLink } from './ship/ShipLink'
import { ShipPortDays } from './ship/ShipPortDays'
import { ShipRoute } from './ship/ShipRoute'

// the map opens without these two tabs: each comes when it is shown for the first time
const ShipCustoms = lazy(() => import('./ship/ShipCustoms').then(m => ({ default: m.ShipCustoms })))
const ShipFacts = lazy(() => import('./ship/ShipFacts').then(m => ({ default: m.ShipFacts })))

const TABS = [
  ['journey', 'Journey'],
  ['customs', 'Customs & documents'],
  ['details', 'Details'],
] as const
type TabKey = (typeof TABS)[number][0]

export default function ShipCard({
  s,
  carrier,
  isAdmin,
  now,
  onCarrier,
  tab: first,
  box,
}: {
  s: Ship
  carrier: Carrier | null
  isAdmin: boolean
  now: number
  onCarrier: (k: string) => void
  tab?: TabKey
  /** The number of the container that was clicked: its timers are marked */
  box?: string | null
}) {
  const [tab, setTab] = useState<TabKey>(first || (s.cx?.hold ? 'customs' : 'journey'))
  const missing = (s.cx?.docs || []).filter(d => d.state === 'MISSING').length
  return (
    <div>
      <ShipMarks s={s} now={now} />
      <ShipDates s={s} now={now} />
      <ShipPortDays s={s} box={box} />
      <Note text={placeNote(s, !!carrier?.estimated)} />
      <ShipRoute s={s} done={journeyDone(s, carrier)} />
      <div role="tablist" style={{ display: 'flex', borderBottom: '1px solid var(--byk-border)', marginBottom: 10 }}>
        {TABS.map(([k, label]) => (
          <Tab key={k} label={label} on={tab === k} badge={k === 'customs' ? missing : 0} onOpen={() => setTab(k)} />
        ))}
      </div>
      {tab === 'journey' && <ShipJourney s={s} onCarrier={onCarrier} />}
      <Suspense fallback={null}>
        {tab === 'customs' && <ShipCustoms s={s} />}
        {tab === 'details' && <ShipFacts s={s} isAdmin={isAdmin} onCarrier={onCarrier} />}
      </Suspense>
      <ShipLink s={s} />
    </div>
  )
}

const Note = ({ text }: { text: string }) =>
  text ? (
    <div style={{ fontSize: 11.5, lineHeight: 1.4, color: 'var(--byk-sub)', margin: '-4px 0 12px' }}>{text}</div>
  ) : null

function Tab({ label, on, badge, onOpen }: { label: string; on: boolean; badge: number; onOpen: () => void }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={() => onOpen()}
      style={{
        flex: 1,
        padding: '7px 4px',
        border: 'none',
        borderBottom: `2px solid ${on ? '#0EA5E9' : 'transparent'}`,
        background: 'transparent',
        cursor: 'pointer',
        fontFamily: font,
        fontSize: 12,
        fontWeight: on ? 700 : 500,
        color: on ? 'var(--byk-text)' : 'var(--byk-sub)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
      }}
    >
      <span>{label}</span>
      {badge ? (
        <span
          translate="no"
          style={{
            minWidth: 16,
            height: 16,
            borderRadius: 8,
            background: '#EF4444',
            color: '#fff',
            fontSize: 10,
            fontWeight: 800,
            lineHeight: '16px',
            padding: '0 4px',
          }}
        >
          {badge}
        </span>
      ) : null}
    </button>
  )
}
