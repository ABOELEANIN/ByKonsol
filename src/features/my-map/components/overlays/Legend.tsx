import type { CSSProperties, ReactNode } from 'react'
import { CAT, CAT_ORDER, font, KIND_COLOR } from '../../lib/mapLib'
import { FLOW_COLOR, PLACE_COLOR } from '../../lib/map-helpers'
import type { MyMap } from '../useMyMap'
import { PortKinds } from './PortLegend'

const FLOWS = [
  ['IMPORT', FLOW_COLOR.IMPORT, 'Import (inbound)'],
  ['EXPORT', FLOW_COLOR.EXPORT, 'Export (outbound)'],
  ['LOCAL', FLOW_COLOR.LOCAL, 'Local'],
  ['MIXED', FLOW_COLOR.MIXED, 'Import + export'],
]
const THINGS = [
  ['VESSEL', KIND_COLOR.VESSEL, 'Vessel'],
  ['FLIGHT', KIND_COLOR.FLIGHT, 'Flight'],
  ['TRUCK', KIND_COLOR.TRUCK, 'Truck'],
  ['PORT', PLACE_COLOR.PORT, 'Port / airport'],
  ['CUSTOMS', PLACE_COLOR.CUSTOMS, 'Customs'],
  ['SITE', PLACE_COLOR.SITE, 'Site'],
]

/** On a phone the legend is opened with a button */
export function LegendButton({ m }: { m: MyMap }) {
  const { legendOpen, setLegendOpen, replayOn } = m
  if (replayOn) return null // the replay stands there
  return (
    <button
      type="button"
      onClick={() => setLegendOpen(o => !o)}
      aria-pressed={legendOpen}
      data-over-map=""
      style={{
        position: 'absolute',
        zIndex: 1000,
        bottom: 10,
        minHeight: 36,
        insetInlineStart: 10,
        border: 'none',
        borderRadius: 8,
        padding: '6px 10px',
        cursor: 'pointer',
        fontFamily: font,
        fontSize: 12,
        fontWeight: 700,
        background: legendOpen ? '#0EA5E9' : 'rgba(255,255,255,.92)',
        color: legendOpen ? '#fff' : '#1E293B',
        boxShadow: '0 2px 8px rgba(0,0,0,.2)',
      }}
    >
      Legend
    </button>
  )
}

const NewLine = () => <span style={{ flexBasis: '100%', height: 0 }} />

const ON_PHONE: CSSProperties = {
  bottom: 54,
  insetInlineStart: 10,
  maxWidth: 'calc(100% - 20px)',
  maxHeight: '55%',
  overflowY: 'auto',
  pointerEvents: 'auto',
}
const ON_WIDE: CSSProperties = { maxWidth: 460, pointerEvents: 'none' }

const Ring = ({ color, children }: { color: string; children: ReactNode }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
    <span style={{ width: 10, height: 10, borderRadius: '50%', border: `2px solid ${color}` }} />
    {children}
  </span>
)

/** The ring around a mark: the state of its shipments, or their organization */
function Rings({ m }: { m: MyMap }) {
  const { byCompany, liveData, compColor } = m
  if (!byCompany)
    return CAT_ORDER.map(k => (
      <Ring key={'c' + k} color={CAT[k].color}>
        {CAT[k].label}
      </Ring>
    ))
  return (liveData?.companies || []).map(c => (
    <Ring key={'k' + c.id} color={compColor[c.id]}>
      <span translate="no">{c.name}</span>
    </Ring>
  ))
}

/** What the lines and colours on the map mean */
export function Legend({ m }: { m: MyMap }) {
  const { narrow, listOpen, replayOn, flows, view, home } = m
  return (
    <div
      style={{
        position: 'absolute',
        zIndex: 999,
        ...(narrow ? ON_PHONE : { ...ON_WIDE, bottom: replayOn ? 112 : 24, insetInlineStart: listOpen ? 312 : 12 }),
        background: 'rgba(6,8,13,.78)',
        color: '#CBD5E1',
        borderRadius: 8,
        padding: '7px 10px',
        fontSize: 11,
        display: 'flex',
        gap: 10,
        rowGap: 5,
        flexWrap: 'wrap',
      }}
    >
      {flows &&
        FLOWS.map(([k, c, l]) => (
          <span key={'f' + k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 16, height: 3, borderRadius: 2, background: c }} />
            <span style={{ color: c, fontSize: 10, marginInlineStart: -2 }}>▶</span>
            {l}
          </span>
        ))}
      {flows && <NewLine />}
      <Rings m={m} />
      {replayOn && (
        <>
          <NewLine />
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 16, height: 3, borderRadius: 2, background: '#FACC15' }} />
            Actual track
          </span>
        </>
      )}
      {narrow && view === '3D' && home && (
        <>
          <NewLine />
          <PortKinds ports={home.ports} />
        </>
      )}
      <NewLine />
      {THINGS.map(([k, c, l]) => (
        <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 9, height: 9, borderRadius: '50%', background: c }} />
          {l}
        </span>
      ))}
    </div>
  )
}
