import { useEffect, useRef, useState, type ReactNode } from 'react'
import { everySecond, timeNow } from '../../lib/clock'
import { fmtNum, type Ship } from '../../lib/mapLib'
import {
  clockNumber,
  clocksOf,
  demurrageOf,
  detentionOf,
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

function Under({ title, d }: { title: string; d: Demurrage | Storage }) {
  if (d.free == null && !d.over && !d.source) return null
  return (
    <div style={{ flex: 1, minWidth: 0, fontSize: 11, color: 'var(--byk-sub)', marginTop: 1 }}>
      <div style={{ fontWeight: 700 }}>{title}</div>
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
/** One container: its number, then storage, demurrage and detention */
function BoxRow({ b, on }: { b: BoxClocks; on: boolean }) {
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (on) row.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [on])
  return (
    <div ref={row} style={{ marginBottom: 6, outline: on ? '2px solid #0EA5E9' : undefined, borderRadius: 8 }}>
      {b.no && (
        <div translate="no" style={{ fontSize: 11, fontWeight: 700, color: 'var(--byk-text)', marginBottom: 2 }}>
          {[b.no, b.size].filter(Boolean).join(' · ')}
        </div>
      )}
      <div style={{ display: 'grid', gap: 6 }}>
        {b.stored && <Timer title="STORAGE" c={b.stored} />}
        {b.demurrage && <Timer title="DEMURRAGE" c={b.demurrage} />}
        {b.detention && <Timer title="DETENTION" c={b.detention} />}
      </div>
    </div>
  )
}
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

/** Per container storage counts up and demurrage counts down; under them the days and costs of the shipment */
export function ShipPortDays({ s, box }: Props & { box?: string | null }) {
  const now = useNow()
  const boxes = clocksOf(s, now)
  if (!boxes.length) return null
  const d = demurrageOf(s, now)
  const away = detentionOf(s, now)
  const st = storageOf(s, now)
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ maxHeight: 260, overflowY: 'auto' }}>
        {boxes.map((b, i) => (
          <BoxRow key={b.no || i} b={b} on={!!box && b.no === box} />
        ))}
      </div>
      <div style={{ display: 'grid', gap: 6 }}>
        {st && <Under title="STORAGE" d={st} />}
        {d && <Under title="DEMURRAGE" d={d} />}
        {away && <Under title="DETENTION" d={away} />}
      </div>
    </div>
  )
}

/** The timers of the most urgent container for the list and the close-up; only while they run */
export function PortDaysLine({ s }: Props) {
  const clocks = urgentClocks(s, useNow())
  if (!clocks.length) return null
  return (
    <div style={{ display: 'grid', fontSize: 11, fontWeight: 700, marginTop: 2 }}>
      {clocks.map(c => (
        <ClockText key={c.words} c={c} />
      ))}
    </div>
  )
}
