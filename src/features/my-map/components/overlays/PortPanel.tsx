import type { ReactNode } from 'react'
import { usePlaceNames } from '../../lib/placeNames'
import { font } from '../../lib/mapLib'
import type { PortDetail } from '../../lib/map-helpers'
import { pinOf } from '../../lib/closeUpOf'
import { kindOf } from '../../lib/portKinds'
import { coordinates, countryName, functionsOf, servicesOf, sizeOf } from '../../lib/portWords'
import type { W3Port } from '../../lib/w3-types'
import type { MyMap } from '../useMyMap'

type Neighbour = NonNullable<W3Port['nb']>

/** Where it is: as the details say, or as the map knows it */
const placeOf = (p: W3Port, d: PortDetail | null) => ({ lat: d?.lat ?? p.lat, lon: d?.lon ?? p.lon })

const whereText = (lat: number | null | undefined, lon: number | null | undefined) =>
  lat != null && lon != null && coordinates(Number(lat), Number(lon))

/** The codes: before the details are there, the code on the map */
function codesOf(p: W3Port, d: PortDetail | null) {
  if (d) return { unl: d.unl, iata: d.iata, icao: d.icao }
  return p.kind === 'A' ? { iata: p.code } : { unl: p.code }
}

const Codes = ({ codes }: { codes: { unl?: string | null; iata?: string | null; icao?: string | null } }) => (
  <>
    <Fact k="UN/LOCODE" v={codes.unl} plain />
    <Fact k="IATA code" v={codes.iata} plain />
    <Fact k="ICAO code" v={codes.icao} plain />
  </>
)

/** The country and the city */
function Where({ cc, d }: { cc: string; d: PortDetail | null }) {
  const tp = usePlaceNames()
  return (
    <>
      <Country cc={cc} stored={d?.country} />
      <Fact k="City" v={d?.city && tp(cc, d.city)} plain />
    </>
  )
}

/** What is known about the port, airport or border crossing that was clicked */
export function PortPanel({ m, info }: { m: MyMap; info: NonNullable<MyMap['portInfo']> }) {
  const { narrow, w3Ref, setPortInfo, setPortCu, setCargoSel, setCloseUp, home } = m
  const { p, d, d2 } = info
  const { lat, lon } = placeOf(p, d)
  const close = () => {
    setPortInfo(null)
    w3Ref.current?.markPort(null)
  }
  const zoomIn = () => {
    setPortCu(pinOf(p, d, d2))
    setCargoSel(null)
    setCloseUp({ type: 'place', key: 'pin:' + p.code })
  }
  return (
    <div
      style={{
        position: 'absolute',
        zIndex: 1001,
        ...(narrow
          ? { insetInlineStart: 10, insetInlineEnd: 10, bottom: 10 }
          : { top: 56, insetInlineEnd: 12, width: 300 }),
        background: '#fff',
        borderRadius: 10,
        boxShadow: '0 6px 24px rgba(15,23,42,.25)',
        fontFamily: font,
        padding: '10px 12px 12px',
        maxHeight: narrow ? '55%' : 'calc(100% - 80px)',
        overflowY: 'auto',
      }}
    >
      <PortFacts p={p} d={d} country={home?.cc || ''} onClose={close} />
      {p.nb && <OtherSide q={p.nb} e={d2 || null} kind={kindOf(p.kind).name} />}
      {lat != null && lon != null && (
        <button
          type="button"
          onClick={zoomIn}
          style={{
            marginTop: 10,
            width: '100%',
            border: 'none',
            borderRadius: 8,
            padding: '8px 10px',
            cursor: 'pointer',
            fontFamily: font,
            fontSize: 12,
            fontWeight: 700,
            background: '#0EA5E9',
            color: '#fff',
          }}
        >
          Zoom in here
        </button>
      )}
    </div>
  )
}

function PortFacts({
  p,
  d,
  country,
  onClose,
}: {
  p: W3Port
  d: PortDetail | null
  country: string
  onClose: () => void
}) {
  const tp = usePlaceNames()
  const kind = kindOf(p.kind)
  const cc = d?.cc || country
  const { lat, lon } = placeOf(p, d)
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <Heading kind={kind.name} color={kind.color} name={tp(cc, d?.name || p.name)}>
          {p.nb && (
            <div translate="no" style={{ fontSize: 12, fontWeight: 700, color: '#B91C1C', marginTop: 2 }}>
              {p.code + ' ⇄ ' + (p.nb.code || p.nb.cc)}
            </div>
          )}
        </Heading>
        <button
          type="button"
          aria-label="Close"
          title="Close"
          onClick={onClose}
          style={{
            border: 'none',
            background: '#F1F5F9',
            borderRadius: 6,
            width: 26,
            height: 26,
            cursor: 'pointer',
            color: '#475569',
            fontSize: 16,
            lineHeight: '26px',
            padding: 0,
          }}
        >
          ×
        </button>
      </div>
      <div style={{ marginTop: 8 }}>
        <Codes codes={codesOf(p, d)} />
        <Where cc={cc} d={d} />
        <Fact k="Functions" v={functionsOf(d).join(' · ')} />
        <Fact k="Size" v={sizeOf(d)} />
        <Fact k="Handles" v={servicesOf(d).join(' · ')} />
        <Fact k="Coordinates" v={whereText(lat, lon)} plain />
        {!d && <div style={{ padding: '6px 0', color: '#64748B', fontSize: 12 }}>Loading…</div>}
      </div>
    </>
  )
}

/** The name of the crossing; without a crossing of its own, the name of the country */
function useSideName(q: Neighbour, e: PortDetail | null) {
  const tp = usePlaceNames()
  const known = q.name || q.cc
  if (q.code) return tp(q.cc, e?.name || known)
  return countryName(e?.cc || q.cc, e?.country) || known
}

/** The crossing on the other side of the border */
function OtherSide({ q, e, kind }: { q: Neighbour; e: PortDetail | null; kind: string }) {
  const cc = e?.cc || q.cc
  const name = useSideName(q, e)
  return (
    <div style={{ marginTop: 10, paddingTop: 8, borderTop: '2px solid #FCA5A5' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 4 }}>
        <Heading kind={kind} color="#7F1D1D" name={name} small />
      </div>
      <Fact k="UN/LOCODE" v={q.code && (e?.unl || q.code)} plain />
      <Where cc={cc} d={e} />
      <Fact k="Functions" v={functionsOf(e).join(' · ')} />
      <Fact k="Coordinates" v={e && whereText(e.lat, e.lon)} plain />
      {q.code && !e && <Fact k="" v="Loading…" />}
    </div>
  )
}

function Heading({
  kind,
  color,
  name,
  small,
  children,
}: {
  kind: string
  color: string
  name: string
  small?: boolean
  children?: ReactNode
}) {
  return (
    <>
      <span
        style={{
          marginTop: 3,
          width: 12,
          height: 12,
          borderRadius: '50%',
          background: color,
          border: '2px solid #fff',
          boxShadow: '0 0 0 1px ' + color,
          flex: '0 0 auto',
        }}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color }}>
          {kind}
        </div>
        <div translate="no" style={{ fontSize: small ? 14 : 15, fontWeight: 700, color: '#0F172A', lineHeight: 1.25 }}>
          {name}
        </div>
        {children}
      </div>
    </>
  )
}

const Country = ({ cc, stored }: { cc: string; stored: string | null | undefined }) => {
  const name = countryName(cc, stored)
  return <Fact k="Country" v={name && name + (cc ? ` (${cc})` : '')} plain />
}

/** One named value, nothing when it is not known; `plain` values are not translated */
function Fact({ k, v, plain }: { k: string; v: string | null | undefined | false; plain?: boolean }) {
  if (!v) return null
  return (
    <div style={{ display: 'flex', gap: 10, padding: '4px 0', borderTop: '1px solid #F1F5F9' }}>
      <span style={{ flex: '0 0 92px', color: '#64748B', fontSize: 11.5 }}>{k}</span>
      <span
        translate={plain ? 'no' : undefined}
        style={{
          flex: 1,
          minWidth: 0,
          color: '#0F172A',
          fontSize: 12.5,
          fontWeight: 600,
          overflowWrap: 'anywhere',
        }}
      >
        {plain ? <bdi>{v}</bdi> : v}
      </span>
    </div>
  )
}
