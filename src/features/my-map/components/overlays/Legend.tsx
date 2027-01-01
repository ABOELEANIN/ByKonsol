import type { CSSProperties, ReactNode } from 'react'
import { loadsAmong, truckLabel, trucksAmong } from '@/shared/lib/loadTypes'
import { vehiclesOf } from '../../lib/vehiclesOf'
import { LoadSign } from '@/shared/ui/LoadSign'
import { BaseName } from '@/shared/ui/VehicleName'
import { CAT, CAT_ORDER, font } from '../../lib/mapLib'
import { FLOW_COLOR } from '../../lib/map-helpers'
import { pinPicture, portSign, vehiclePicture } from '../../lib/pins'
import { PORT_ROLES, ROLE_LABEL } from '../../lib/shipPorts'
import type { MyMap } from '../useMyMap'
import { PortKinds } from './PortKinds'

const FLOWS = [
  ['IMPORT', FLOW_COLOR.IMPORT, 'Import (inbound)'],
  ['EXPORT', FLOW_COLOR.EXPORT, 'Export (outbound)'],
  ['LOCAL', FLOW_COLOR.LOCAL, 'Local'],
  ['MIXED', FLOW_COLOR.MIXED, 'Import + export'],
]
const THINGS = [
  [vehiclePicture('VESSEL'), 'Vessel'],
  [vehiclePicture('FLIGHT'), 'Flight'],
  [vehiclePicture('TRUCK'), 'Truck'],
  [pinPicture('PORT'), 'Port / airport'],
  [pinPicture('CUSTOMS'), 'Customs'],
  [pinPicture('SITE'), 'Site'],
]

/** On a wide screen: beside the list, and above the replay; `up` is the room for the button under the legend */
const wideCorner = ({ listOpen, replayOn }: MyMap, up = 0): CSSProperties => ({
  bottom: (replayOn ? 128 : 24) + up,
  insetInlineStart: listOpen ? 312 : 12,
})

/** The legend is opened and closed with a button */
export function LegendButton({ m }: { m: MyMap }) {
  const { legendOpen, setLegendOpen, replayOn, narrow } = m
  if (narrow && replayOn) return null // the replay stands there
  return (
    <button
      type="button"
      onClick={() => setLegendOpen(o => !o)}
      aria-pressed={legendOpen}
      data-over-map=""
      style={{
        position: 'absolute',
        zIndex: 1000,
        ...(narrow ? { bottom: 10, insetInlineStart: 10 } : wideCorner(m)),
        minHeight: 36,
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
/** On a wide screen it ends before the buttons on the other side, which move aside for the details of what is chosen */
const onWide = (m: MyMap): CSSProperties => ({
  ...wideCorner(m, 44),
  maxWidth: `min(460px, calc(100% - ${(m.listOpen ? 312 : 12) + (m.sel ? 412 : 60)}px))`,
  pointerEvents: 'none',
})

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

/** The kinds of ports of the country, while nothing is chosen on the globe */
function Ports({ m: { view, home, sel, replayOn } }: { m: MyMap }) {
  if (view !== '3D' || !home || sel || replayOn) return null
  return (
    <>
      <NewLine />
      <PortKinds ports={home.ports} />
    </>
  )
}

/** The load types of the shipments on the map */
const Loads = ({ m }: { m: MyMap }) =>
  loadsAmong(m.ships.map(s => s.load)).map(t => (
    <span key={t.code} title={t.rule} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      <LoadSign load={t.code} on="dark" />
      {t.label}
    </span>
  ))

const Thing = ({ picture, children }: { picture: string; children: ReactNode }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
    <span style={{ width: 18, height: 18, background: `${picture} center/100% 100%` }} />
    {children}
  </span>
)

/** What the lines and colours on the map mean */
export function Legend({ m }: { m: MyMap }) {
  const { narrow, replayOn, flows, shipPorts } = m
  const signs = PORT_ROLES.filter(role => shipPorts.some(p => p.roles.includes(role)))
  const things = [...signs.map(role => [portSign(role), ROLE_LABEL[role]]), ...THINGS]
  return (
    <div
      style={{
        position: 'absolute',
        zIndex: 999,
        ...(narrow ? ON_PHONE : onWide(m)),
        background: 'rgba(4,17,26,.78)',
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
      <Ports m={m} />
      <NewLine />
      {things.map(([picture, l]) => (
        <Thing key={l} picture={picture}>
          {l}
        </Thing>
      ))}
      {trucksAmong(m.ships.flatMap(vehiclesOf).map(code => code.split('-')[0])).map(base => (
        <Thing key={base} picture={vehiclePicture('TRUCK', base)}>
          {truckLabel(base) || <BaseName base={base} />}
        </Thing>
      ))}
      <NewLine />
      <Loads m={m} />
    </div>
  )
}
