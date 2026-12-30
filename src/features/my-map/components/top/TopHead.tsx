import type { ReactNode } from 'react'
import { hourText } from '@/shared/lib/when'
import { lang } from '../../lib/mapLib'
import type { MyMap } from '../useMyMap'

const NARROW = { alignItems: 'center', gap: 8 }
const WIDE = { alignItems: 'flex-end', gap: 16 }

/** What the map shows */
function About({ m }: { m: MyMap }) {
  if (!m.director)
    return <>Live position of your import and export shipments: vessels, flights, trucks, ports and customs</>
  return (
    <>
      <span>All shipments of your organizations on one map</span> ·{' '}
      <span translate="no">{m.liveData?.companies?.length || 0}</span> <span>organizations</span>
    </>
  )
}

/** Name of the page, how fresh the map is, and the organization */
export function TopHead({ m }: { m: MyMap }) {
  const { companyName, narrow, admin } = m
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', ...(narrow ? NARROW : WIDE) }}>
      <div style={{ flex: narrow ? '1 1 200px' : '1 1 320px', minWidth: 0 }}>
        <div style={{ fontSize: 11, letterSpacing: '0.12em', color: '#129AF1', fontWeight: 600 }}>OPERATIONS</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h1
            style={{
              margin: 0,
              fontSize: narrow ? 20 : 24,
              fontWeight: 800,
              color: 'var(--byk-text)',
              letterSpacing: '0.02em',
            }}
          >
            MY MAP
          </h1>
          <Marks m={m} />
          <Live m={m} />
        </div>
        <div style={{ fontSize: 13, color: 'var(--byk-sub)', marginTop: 2, display: narrow ? 'none' : undefined }}>
          <About m={m} />
          {!admin && <span translate="no"> · {companyName}</span>}
        </div>
      </div>
    </div>
  )
}

const Marks = ({ m }: { m: MyMap }) => (
  <>
    {m.director && <Mark color="#8844F5">DIRECTOR VIEW</Mark>}
    {m.anySample && (
      <Mark
        color="#F59E0B"
        title="Sample data from the simulator. It is replaced by real shipments when you switch to real data."
      >
        SAMPLE DATA
      </Mark>
    )}
  </>
)

const Mark = ({ color, title, children }: { color: string; title?: string; children: ReactNode }) => (
  <span
    title={title}
    style={{
      fontSize: 11,
      fontWeight: 700,
      letterSpacing: '0.08em',
      color,
      border: `1px solid ${color}`,
      borderRadius: 4,
      padding: '2px 7px',
    }}
  >
    {children}
  </span>
)

function Live({ m }: { m: MyMap }) {
  const { err, updated, replayOn } = m
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--byk-sub)' }}>
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          background: replayOn ? '#FACC15' : err ? '#EF4444' : '#22C55E',
          boxShadow: err || replayOn ? 'none' : '0 0 0 3px rgba(34,197,94,.2)',
        }}
      />
      {replayOn ? <span style={{ color: '#CA8A04', fontWeight: 700 }}>Replay</span> : err ? 'Offline' : 'Live'}
      {updated && !err && !replayOn ? (
        <span>
          {' '}
          ·{' '}
          <span translate="no">
            {hourText(updated, lang(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </span>
        </span>
      ) : null}
    </span>
  )
}
