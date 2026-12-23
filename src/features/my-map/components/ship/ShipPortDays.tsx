import type { ReactNode } from 'react'
import { fmtNum, fmtSpan, type Ship } from '../../lib/mapLib'
import { demurrageColor, demurrageOf, storageColor, storageOf, type Demurrage, type Storage } from '../../lib/portDays'

type Props = { s: Ship; now: number }
const Num = ({ children }: { children: ReactNode }) => <span translate="no">{children}</span>

/** Demurrage: time left of the free days, then the days over them */
function DemurrageCount({ d }: { d: Demurrage }) {
  if (d.free == null) return <span>Free days not entered</span>
  if (d.over)
    return (
      <>
        <Num>{fmtNum(d.over)}</Num> <span>days over the free days</span>
      </>
    )
  if (!d.running) return <span>Returned in the free days</span>
  return (
    <>
      <Num>{fmtSpan(d.left)}</Num> <span>free days left</span>
    </>
  )
}

const StorageCount = ({ d }: { d: Storage }) => (
  <>
    <Num>{fmtNum(d.days)}</Num> <span>{d.running ? 'days in storage' : 'days stored'}</span>
  </>
)

function Under({ d }: { d: Demurrage | Storage }) {
  return (
    <div style={{ fontSize: 11, color: 'var(--byk-sub)', marginTop: 1 }}>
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
const Big = ({ color, children }: { color: string; children: ReactNode }) => (
  <div style={{ fontSize: 13, fontWeight: 800, color, lineHeight: 1.3 }}>{children}</div>
)

/** Demurrage counts down, storage counts up */
export function ShipPortDays({ s, now }: Props) {
  const d = demurrageOf(s, now)
  const st = storageOf(s, now)
  if (!d && !st) return null
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', gap: 8, marginBottom: 12 }}>
      {d && (
        <Box title="DEMURRAGE" color={demurrageColor(d)}>
          <Big color={demurrageColor(d)}>
            <DemurrageCount d={d} />
          </Big>
          <Under d={d} />
        </Box>
      )}
      {st && (
        <Box title="STORAGE" color={storageColor(st)}>
          <Big color={storageColor(st)}>
            <StorageCount d={st} />
          </Big>
          <Under d={st} />
        </Box>
      )}
    </div>
  )
}

/** The same two counts in one line, for the list; only while they run */
export function PortDaysLine({ s, now }: Props) {
  const d = demurrageOf(s, now)
  const st = storageOf(s, now)
  const showD = !!d?.running && d.free != null
  if (!showD && !st?.running) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 10px', fontSize: 11, fontWeight: 700, marginTop: 2 }}>
      {showD && (
        <span style={{ color: demurrageColor(d) }}>
          <DemurrageCount d={d} />
        </span>
      )}
      {st?.running && (
        <span style={{ color: storageColor(st) }}>
          <StorageCount d={st} />
        </span>
      )}
    </div>
  )
}
