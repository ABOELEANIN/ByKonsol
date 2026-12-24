'use client'
import { useState, type CSSProperties } from 'react'
import { land } from './mapDots'

const SHIP = 'M3 17L1 12 12 8 23 12 21 17M5 10V5H19V10M10 5V2H14V5M12 9V16M2 20Q5 22 8 19Q12 22 16 19Q19 22 22 20'
const PLANE =
  'M21 3Q19 1 16 4L12 8 3 6 1 8 9 12 5 17 2 17 1 18 6 20 8 23 9 22 8 19 13 15 17 23 19 21 17 12 21 7Q23 5 21 3Z'
const MAP = 'M2 5L9 2 15 5 22 2V19L15 22 9 19 2 22ZM9 2V19M15 5V22'

/** Made-up shipments; the lines on the map are drawn by hand */
const TRIPS = [
  {
    ...{ number: 'SH-2841', next: 'Suez Canal', arrival: '18 Jan', share: '62%' },
    ...{ name: 'Shanghai → Alexandria', state: 'At sea', icon: SHIP, tone: 'var(--a1)', at: '457 137' },
    line: 'M508 84 Q525 110 480 134 Q459 148 443 126 Q427 108 374 116 L350 83 346 84',
    ends: [
      [508, 84],
      [346, 84],
    ],
  },
  {
    ...{ number: 'AW-1062', next: 'London Heathrow', arrival: '24 Dec', share: '51%' },
    ...{ name: 'New York → London', state: 'In flight', icon: PLANE, tone: 'var(--a2)', at: '228 21' },
    line: 'M162 66 Q224 -14 293 47',
    ends: [
      [162, 66],
      [293, 47],
    ],
  },
  {
    ...{ number: 'SH-3096', next: 'Cape Town', arrival: '03 Jan', share: '53%' },
    ...{ name: 'Santos → Cape Town', state: 'At sea', icon: SHIP, tone: 'var(--a3)', at: '272 210' },
    line: 'M211 181 Q268 239 326 199',
    ends: [
      [211, 181],
      [326, 199],
    ],
  },
]
type Trip = (typeof TRIPS)[number]

const Sign = ({ d }: { d: string }) => (
  <svg
    width="21"
    height="21"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
)

const Route = ({ t, active }: { t: Trip; active: boolean }) => (
  <g className={active ? 'route active' : 'route'} color={t.tone} fill="currentColor">
    <path d={t.line} fill="none" stroke="currentColor" strokeWidth="2.3" />
    {t.ends.map(([cx, cy]) => (
      <g key={cx}>
        <circle cx={cx} cy={cy} r="11" opacity=".24" />
        <circle cx={cx} cy={cy} r="5" stroke="white" strokeWidth="1.6" />
      </g>
    ))}
    <path className="route-flow" d={t.line} fill="none" stroke="white" strokeWidth="1.6" strokeDasharray="3 12" />
    <g transform={`translate(${t.at})`}>
      <circle r="15" fill="var(--bg)" stroke="currentColor" />
      <path
        transform="translate(-9 -9) scale(.75)"
        d={t.icon}
        fill="none"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </g>
  </g>
)

/** Three sample shipments on a small world map */
export function MapDemo() {
  const [active, setActive] = useState(0)
  const [paused, setPaused] = useState(false)
  const now = TRIPS[active]
  const motion = paused ? 'Play map animation' : 'Pause map animation'
  return (
    <div className={paused ? 'console paused' : 'console'}>
      <div className="console-head">
        <Sign d={MAP} />
        <strong>Shipment overview</strong>
        <small>Sample data</small>
        <button className="motion" type="button" aria-label={motion} title={motion} onClick={() => setPaused(!paused)}>
          {paused ? '▶' : 'Ⅱ'}
        </button>
      </div>
      <svg className="world" viewBox="0 0 600 252" aria-hidden="true">
        <path stroke="var(--a2)" opacity=".49" strokeLinecap="round" strokeWidth="2.45" d={land} />
        {TRIPS.map((t, i) => (
          <Route key={t.number} t={t} active={active === i} />
        ))}
      </svg>
      <div aria-live="polite">
        <div className="journey" key={active}>
          <span>
            Shipment<b>{now.number}</b>
          </span>
          <span>
            Next stop<b>{now.next}</b>
          </span>
          <span>
            Arrival<b>{now.arrival}</b>
          </span>
          <span className="progress">
            {now.share}
            <i style={{ '--pct': now.share } as CSSProperties} />
          </span>
        </div>
      </div>
      {TRIPS.map((t, i) => (
        <button
          key={t.number}
          type="button"
          className="trip"
          style={{ '--tone': t.tone } as CSSProperties}
          aria-pressed={active === i}
          onClick={() => setActive(i)}
        >
          <Sign d={t.icon} />
          <span>{t.name}</span>
          <span>{t.state}</span>
        </button>
      ))}
    </div>
  )
}
