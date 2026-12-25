import type { CSSProperties } from 'react'
import { font } from '../../lib/mapLib'
import { pinPicture } from '../../lib/pins'
import { kindsOf, switched } from '../../lib/portKinds'
import type { MyMap } from '../useMyMap'

const pickerBox: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  background: 'rgba(255,255,255,.92)',
  borderRadius: 8,
  paddingBlock: '3px',
  paddingInline: '8px 4px',
  maxWidth: '100%',
  boxSizing: 'border-box',
  boxShadow: '0 2px 8px rgba(0,0,0,.2)',
  fontSize: 11,
  fontWeight: 700,
  color: '#64748B',
}
const pickerList: CSSProperties = {
  border: '1px solid #CBD5E1',
  borderRadius: 6,
  padding: '3px 6px',
  fontFamily: font,
  fontSize: 12,
  fontWeight: 600,
  color: '#0F172A',
  background: '#fff',
  minWidth: 0,
  cursor: 'pointer',
}

/** Colours by status or by organization */
export function ColourBy({ m }: { m: MyMap }) {
  const { colorBy, setColorBy } = m
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        background: 'rgba(255,255,255,.92)',
        borderRadius: 8,
        padding: 3,
        boxShadow: '0 2px 8px rgba(0,0,0,.2)',
      }}
    >
      <span style={{ fontSize: 10, fontWeight: 700, color: '#64748B', padding: '0 6px', letterSpacing: '0.06em' }}>
        COLOUR BY
      </span>
      {(['status', 'company'] as const).map(v => (
        <button
          key={v}
          type="button"
          onClick={() => setColorBy(v)}
          style={{
            border: 'none',
            borderRadius: 6,
            padding: '4px 9px',
            cursor: 'pointer',
            fontFamily: font,
            fontSize: 11,
            fontWeight: 700,
            background: colorBy === v ? '#0EA5E9' : 'transparent',
            color: colorBy === v ? '#fff' : '#1E293B',
          }}
        >
          {v === 'status' ? 'Status' : 'Organization'}
        </button>
      ))}
    </div>
  )
}

/** For the Portal Super Admin and Portal Admins only: the map of every Portal Customer, or of one (owner, 25 Dec 2026) */
export function CustomerPicker({ m }: { m: MyMap }) {
  const { company, setCompany, setSel, liveData, picksCustomer, inCloseUp, narrow, setMapOpt } = m
  if (!picksCustomer || inCloseUp || !liveData?.companies?.length) return null
  return (
    <label style={pickerBox}>
      <span>Portal Customer</span>
      <select
        value={company}
        onChange={e => {
          setSel(null)
          setCompany(e.target.value)
          if (narrow) setMapOpt(false)
        }}
        aria-label="Portal Customer"
        style={{ ...pickerList, maxWidth: narrow ? 150 : 210 }}
      >
        <option value="">All Portal Customers</option>
        {liveData.companies.map(c => (
          <option key={c.id} value={c.id} translate="no">
            {c.name}
          </option>
        ))}
      </select>
    </label>
  )
}

/** The country whose ports are shown */
export function CountryPicker({ m }: { m: MyMap }) {
  const { home, pickCc, setPickCc, setSel, countries, narrow, setMapOpt } = m
  return (
    <label style={pickerBox}>
      <span>Country</span>
      <select
        translate="no"
        value={home?.cc || pickCc}
        onChange={e => {
          setSel(null)
          setPickCc(e.target.value === home?.home ? '' : e.target.value)
          if (narrow) setMapOpt(false)
        }}
        aria-label="Country"
        style={{ ...pickerList, maxWidth: narrow ? 150 : 210 }}
      >
        {!home && <option value="">—</option>}
        {countries.map(c => (
          <option key={c.code} value={c.code}>
            {c.name}
            {home?.home === c.code ? ' ⌂' : ''}
          </option>
        ))}
      </select>
    </label>
  )
}

const rowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 7,
  padding: '4px 6px',
  borderRadius: 5,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  color: '#0F172A',
  fontWeight: 600,
  fontSize: 12,
}

/** Which kinds of ports are shown */
export function PortTypes({ m }: { m: MyMap }) {
  const { home, portKinds, setPortKinds, w3Ref, narrow } = m
  const kinds = kindsOf(home?.ports || [])
  const all = kinds.map(k => k.kind)
  const on = portKinds ? all.filter(k => portKinds.includes(k)) : all
  const put = (next: string[] | null) => {
    setPortKinds(next)
    w3Ref.current?.setPortKinds(next)
  }
  if (!all.length) return null
  return (
    <details
      style={{
        position: 'relative',
        background: 'rgba(255,255,255,.92)',
        borderRadius: 8,
        boxShadow: '0 2px 8px rgba(0,0,0,.2)',
        fontSize: 11,
        fontWeight: 700,
        color: '#64748B',
      }}
    >
      <summary
        style={{
          listStyle: 'none',
          cursor: 'pointer',
          padding: '6px 10px',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          userSelect: 'none',
        }}
      >
        <span>Port types</span>
        <span translate="no" style={{ color: portKinds ? '#0EA5E9' : '#0F172A' }}>
          {on.length}/{all.length} ▾
        </span>
      </summary>
      <div
        style={{
          position: 'absolute',
          top: '100%',
          ...(narrow ? { insetInlineEnd: 0 } : { insetInlineStart: 0 }),
          marginTop: 4,
          zIndex: 1000,
          background: '#fff',
          borderRadius: 8,
          boxShadow: '0 4px 14px rgba(0,0,0,.25)',
          padding: 6,
          minWidth: 190,
        }}
      >
        <label style={rowStyle}>
          <input type="checkbox" checked={!portKinds} onChange={() => put(portKinds ? null : [])} />
          <span>All</span>
        </label>
        <div style={{ height: 1, background: '#E2E8F0', margin: '3px 0' }} />
        {kinds.map(({ kind: k, name }) => (
          <label key={k} style={rowStyle}>
            <input type="checkbox" checked={on.includes(k)} onChange={() => put(switched(all, portKinds, k))} />
            <span
              style={{
                width: 20,
                height: 20,
                background: `url(${pinPicture(k)}) center/100% 100%`,
                flex: '0 0 auto',
              }}
            />
            <span>{name}</span>
          </label>
        ))}
      </div>
    </details>
  )
}
