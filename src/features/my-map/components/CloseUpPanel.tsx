// My MAP: the panel beside the close-up of one carrier or place.
import { useEffect, useRef } from 'react'
import type { Ship, Carrier } from '../lib/mapLib'
import { STATUS, DIR_LABEL, KIND_LABEL, KIND_COLOR, font, mono, fmtDate, fmtNum } from '../lib/mapLib'
import { Grip, panelBox } from './details/frame'
import ShipCard from './ShipCard'
import { PLACE_COLOR, PLACE_LABEL } from '../lib/map-helpers'

export function CloseUpPanel({
  carrier,
  place,
  ships,
  colors,
  cargoSel,
  isAdmin,
  now,
  onSel,
  onBack,
  narrow,
  min,
  onMin,
}: {
  carrier: Carrier | null
  place: { name: string; kind: string } | null
  ships: Ship[]
  colors: Record<string, string>
  cargoSel: string | null
  isAdmin: boolean
  now: number
  onSel: (ref: string | null) => void
  onBack: () => void
  narrow: boolean
  min: boolean
  onMin: (m: boolean) => void
}) {
  const c = carrier
  const kind = c ? c.kind : place ? place.kind : ''
  const color = c ? KIND_COLOR[c.kind] : PLACE_COLOR[kind] || PLACE_COLOR.SITE
  const moving = c && c.state === 'UNDERWAY'
  const sum = (f: (s: Ship) => number | null | undefined) => ships.reduce((a, s) => a + (Number(f(s)) || 0), 0)
  const boxes = sum(s => (s.containers || []).length)
  const values: Record<string, number> = {}
  ships.forEach(s => {
    if (s.value != null) values[s.currency || ''] = (values[s.currency || ''] || 0) + Number(s.value)
  })
  const selRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (cargoSel && selRef.current) selRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [cargoSel])
  const stat = (label: string, v: React.ReactNode) => (
    <div
      style={{
        background: 'var(--byk-bg)',
        border: '1px solid var(--byk-border)',
        borderRadius: 7,
        padding: '6px 8px',
        minWidth: 0,
      }}
    >
      <div style={{ fontSize: 10, color: 'var(--byk-sub)' }}>{label}</div>
      <div
        translate="no"
        style={{
          fontSize: 14,
          fontWeight: 800,
          color: 'var(--byk-text)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {v}
      </div>
    </div>
  )
  return (
    <div style={panelBox(narrow, min)}>
      {narrow && <Grip min={min} onMin={onMin} color={color} />}
      <div
        style={{
          padding: narrow ? '4px 14px 10px' : '12px 14px',
          borderBottom: '1px solid var(--byk-border)',
          borderTop: narrow ? undefined : `3px solid ${color}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 11, letterSpacing: '0.1em', color, fontWeight: 700 }}>
            {(c ? KIND_LABEL[c.kind] : PLACE_LABEL[kind] || '').toUpperCase()}
          </span>
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: '#0EA5E9',
              border: '1px solid #0EA5E9',
              borderRadius: 3,
              padding: '0 5px',
            }}
          >
            CLOSE-UP
          </span>
          <span style={{ flex: 1 }} />
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to map"
            title="Back to map"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--byk-sub)',
              fontSize: 18,
              cursor: 'pointer',
              lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>
        <div translate="no" style={{ fontSize: 18, fontWeight: 800, color: 'var(--byk-text)', marginTop: 2 }}>
          {c ? c.name : place?.name}
        </div>
        {c && (
          <div
            style={{ fontSize: 12, color: 'var(--byk-sub)', marginTop: 3, display: 'flex', gap: 8, flexWrap: 'wrap' }}
          >
            <span translate="no" style={{ color: 'var(--byk-text)' }}>
              {c.from || c.from_code} → {c.to || c.to_code}
            </span>
            <span style={{ color: moving ? '#22C55E' : 'var(--byk-sub)', fontWeight: 600 }}>
              {moving
                ? c.kind === 'FLIGHT'
                  ? 'Airborne'
                  : c.kind === 'TRUCK'
                    ? 'On the road'
                    : 'Under way'
                : c.kind === 'FLIGHT'
                  ? 'On the ground'
                  : c.kind === 'TRUCK'
                    ? 'Parked'
                    : 'In port'}
            </span>
            <span>
              ETA <span translate="no">{fmtDate(c.eta)}</span>
            </span>
            {c.operator && <span translate="no">{c.operator}</span>}
            {c.ident && (
              <span translate="no" style={{ fontFamily: mono }}>
                {c.ident}
              </span>
            )}
          </div>
        )}
      </div>
      <div
        style={{ overflowY: 'auto', padding: '10px 14px 14px', flex: 1, display: narrow && min ? 'none' : undefined }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, marginBottom: 12 }}>
          {stat('Shipments', fmtNum(ships.length))}
          {stat('Packages', fmtNum(sum(s => s.packages)))}
          {stat('Gross weight', `${fmtNum(sum(s => s.gross_kg))} kg`)}
          {stat(
            'Volume',
            `${fmtNum(
              sum(s => s.cbm),
              1,
            )} m³`,
          )}
          {stat('Containers', fmtNum(boxes))}
          {stat(
            'Value',
            Object.keys(values)
              .map(k => `${fmtNum(values[k])} ${k}`)
              .join(' · ') || '—',
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '2px 0 6px' }}>
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--byk-text)' }}>
            {c ? 'CARGO ON BOARD' : 'CARGO AT THIS PLACE'}
          </span>
          <span style={{ flex: 1 }} />
          {cargoSel && (
            <button
              type="button"
              onClick={() => onSel(null)}
              style={{
                background: 'transparent',
                border: '1px solid var(--byk-border)',
                color: 'var(--byk-sub)',
                borderRadius: 5,
                fontSize: 11,
                padding: '2px 7px',
                cursor: 'pointer',
                fontFamily: font,
              }}
            >
              Show all cargo
            </button>
          )}
        </div>
        {!ships.length && (
          <div style={{ fontSize: 13, color: 'var(--byk-sub)', padding: '8px 0' }}>
            No cargo of yours here right now.
          </div>
        )}
        {ships.length > 0 && !cargoSel && (
          <div style={{ fontSize: 11, color: 'var(--byk-sub)', marginBottom: 6 }}>
            Click a shipment to light up its cargo
          </div>
        )}
        {ships.map(s => {
          const st = STATUS[s.status]
          const on = cargoSel === s.reference
          const col = colors[s.reference]
          return (
            <div
              key={s.id}
              ref={on ? selRef : undefined}
              style={{
                border: `1px solid ${on ? col : 'var(--byk-border)'}`,
                borderRadius: 8,
                marginBottom: 7,
                overflow: 'hidden',
                background: on ? col + '12' : undefined,
              }}
            >
              <div
                onClick={() => onSel(on ? null : s.reference)}
                role="button"
                tabIndex={0}
                className="byk-mm-row"
                onKeyDown={e => {
                  if (e.key === 'Enter') onSel(on ? null : s.reference)
                }}
                style={{ padding: '8px 9px', cursor: 'pointer', borderInlineStart: `5px solid ${col}` }}
              >
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span translate="no" style={{ fontWeight: 700, fontSize: 13, color: 'var(--byk-text)' }}>
                    {s.reference}
                  </span>
                  <span style={{ fontSize: 10, color: 'var(--byk-sub)' }}>{DIR_LABEL[s.direction]}</span>
                  <span style={{ flex: 1 }} />
                  <span style={{ fontSize: 11, color: st?.color, fontWeight: 600 }}>{st?.label || s.status}</span>
                </div>
                {s.acid && (
                  <div style={{ fontFamily: mono, fontSize: 11, color: 'var(--byk-sub)' }}>
                    ACID <span translate="no">{s.acid}</span>
                  </div>
                )}
                <div translate="no" style={{ fontSize: 12, color: 'var(--byk-text)', marginTop: 1 }}>
                  {s.goods}
                  {isAdmin && s.company ? ` · ${s.company}` : ''}
                </div>
                <div
                  style={{
                    display: 'flex',
                    gap: 10,
                    flexWrap: 'wrap',
                    fontSize: 11,
                    color: 'var(--byk-sub)',
                    marginTop: 3,
                  }}
                >
                  {s.packages != null && (
                    <span>
                      <span translate="no">{fmtNum(s.packages)}</span> <span>Packages</span>
                    </span>
                  )}
                  {s.gross_kg != null && <span translate="no">{fmtNum(s.gross_kg)} kg</span>}
                  {s.cbm != null && <span translate="no">{fmtNum(s.cbm, 1)} m³</span>}
                  {(s.containers || []).length > 0 && (
                    <span>
                      <span translate="no">{(s.containers || []).length}</span> <span>Containers</span>
                    </span>
                  )}
                </div>
              </div>
              {on && (
                <div style={{ padding: '4px 10px 10px' }}>
                  <ShipCard s={s} carrier={carrier} isAdmin={isAdmin} now={now} onCarrier={() => undefined} />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
