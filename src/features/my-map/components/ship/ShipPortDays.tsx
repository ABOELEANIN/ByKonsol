import { useEffect, useState, type ReactNode } from 'react'
import { everySecond, timeNow } from '../../lib/clock'
import { fmtNum, type Ship } from '../../lib/mapLib'
import {
  clockNumber,
  clocksOf,
  demurrageOf,
  storageOf,
  urgentClocks,
  type BoxClocks,
  type Clock,
  type Demurrage,
  type Storage,
} from '../../lib/portDays'

type Props = { s: Ship }
const Num = ({ children }: { children: ReactNode }) => (
  <span translate="no" dir="ltr" style={{ fontVariantNumeric: 'tabular-nums', unicodeBidi: 'isolate' }}>
    {children}
  </span>
)

/** The time now, again every second */
function useNow() {
  const [now, setNow] = useState(timeNow)
  useEffect(() => everySecond(() => setNow(timeNow())), [])
  return now
}

function ClockText({ c }: { c: Clock }) {
  const n = clockNumber(c)
  return (
    <span style={{ color: c.color }}>
      {n && (
        <>
          <Num>{n}</Num>{' '}
        </>
      )}
      <span>{c.words}</span>
    </span>
  )
}

function Under({ d }: { d: Demurrage | Storage }) {
  return (
    <div style={{ flex: 1, minWidth: 0, fontSize: 11, color: 'var(--byk-sub)', marginTop: 1 }}>
      {d.free != null && (
        <div>
          <span>Free days</span>: <Num>{fmtNum(d.free)}</Num>
        </div>
      )}
      {d.over > 0 && (
        <div>
          <span>Charged days</span>: <Num>{fmtNum(d.over)}</Num>
        </div>
      )}
      {d.over > 0 &&
        (d.cost == null ? (
          <div>No price entered</div>
        ) : (
          <div>
            <span>Cost so far</span>:{' '}
            <Num>
              {fmtNum(d.cost, 2)} {d.currency}
            </Num>
          </div>
        ))}
      {d.source && (
        <div>
          <span>Contract</span>: <Num>{d.source}</Num>
        </div>
      )}
    </div>
  )
}

const Box = ({ title, color, children }: { title: string; color: string; children: ReactNode }) => (
  <div
    style={{
      flex: 1,
      minWidth: 0,
      background: 'var(--byk-bg)',
      border: '1px solid var(--byk-border)',
      borderInlineStart: `3px solid ${color}`,
      borderRadius: 8,
      padding: '8px 10px',
    }}
  >
    <div style={{ fontSize: 10, color: 'var(--byk-sub)', letterSpacing: '0.06em' }}>{title}</div>
    {children}
  </div>
)
/** One container: its number, and its timers side by side */
const BoxRow = ({ b }: { b: BoxClocks }) => (
  <div style={{ marginBottom: 6 }}>
    {b.no && (
      <div translate="no" style={{ fontSize: 11, fontWeight: 700, color: 'var(--byk-text)', marginBottom: 2 }}>
        {[b.no, b.size].filter(Boolean).join(' · ')}
      </div>
    )}
    <div style={{ display: 'flex', gap: 8 }}>
      {b.demurrage && <Timer title="DEMURRAGE" c={b.demurrage} />}
      <Timer title="STORAGE" c={b.stored} />
    </div>
  </div>
)
function Timer({ title, c }: { title: string; c: Clock }) {
  const n = clockNumber(c)
  return (
    <Box title={title} color={c.color}>
      {n && (
        <div style={{ fontSize: 16, fontWeight: 800, color: c.color, lineHeight: 1.3 }}>
          <Num>{n}</Num>
        </div>
      )}
      <div style={{ fontSize: 11, fontWeight: 700, color: c.color }}>{c.words}</div>
    </Box>
  )
}

/** Per container demurrage counts down and storage counts up; under them the days and costs of the shipment */
export function ShipPortDays({ s }: Props) {
  const now = useNow()
  const boxes = clocksOf(s, now)
  if (!boxes.length) return null
  const d = demurrageOf(s, now)
  const st = storageOf(s, now)
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ maxHeight: 260, overflowY: 'auto' }}>
        {boxes.map((b, i) => (
          <BoxRow key={b.no || i} b={b} />
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        {d && <Under d={d} />}
        {st && <Under d={st} />}
      </div>
    </div>
  )
}

/** The timers of the most urgent container in one line, for the list and the close-up; only while they run */
export function PortDaysLine({ s }: Props) {
  const clocks = urgentClocks(s, useNow())
  if (!clocks.length) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 10px', fontSize: 11, fontWeight: 700, marginTop: 2 }}>
      {clocks.map(c => (
        <ClockText key={c.words} c={c} />
      ))}
    </div>
  )
}
