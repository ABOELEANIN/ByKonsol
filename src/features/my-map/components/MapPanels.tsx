// My MAP: side panels (close-up panel, details panel and their frame).
import { useEffect, useRef } from 'react'
import type { Ship, Carrier } from '../lib/mapLib'
import { STATUS, DIR_LABEL, KIND_LABEL, KIND_COLOR, CAT, catOf, font, mono, fmtDate, fmtNum } from '../lib/mapLib'
import ShipCard from './ShipCard'
import { type Sel, PLACE_COLOR, PLACE_LABEL, placeKind, ICON } from '../lib/map-helpers'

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

// the details panel: a card on the right, or a sheet at the bottom on a phone (min: only its header shows)
function panelBox(narrow: boolean, min: boolean): React.CSSProperties {
  const base: React.CSSProperties = {
    position: 'absolute',
    zIndex: 1001,
    background: 'var(--byk-surface)',
    border: '1px solid var(--byk-border)',
    boxShadow: '0 10px 40px rgba(0,0,0,.45)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    animation: 'bykMmIn .22s ease-out',
  }
  if (narrow)
    return {
      ...base,
      left: 0,
      right: 0,
      bottom: 0,
      height: min ? undefined : '58%',
      borderRadius: '14px 14px 0 0',
      borderBottom: 'none',
    }
  return {
    ...base,
    top: 10,
    bottom: 10,
    insetInlineEnd: 10,
    width: 360,
    maxWidth: 'calc(100% - 20px)',
    borderRadius: 10,
  }
}
function Grip({ min, onMin, color }: { min: boolean; onMin: (m: boolean) => void; color: string }) {
  return (
    <button
      type="button"
      onClick={() => onMin(!min)}
      aria-label={min ? 'Show details' : 'Hide details'}
      title={min ? 'Show details' : 'Hide details'}
      style={{
        flexShrink: 0,
        width: '100%',
        padding: '7px 0 5px',
        background: 'transparent',
        border: 'none',
        borderTop: `3px solid ${color}`,
        cursor: 'pointer',
      }}
    >
      <span
        style={{
          display: 'block',
          width: 44,
          height: 5,
          borderRadius: 3,
          background: 'var(--byk-muted)',
          margin: '0 auto',
        }}
      />
    </button>
  )
}

export function Details({
  sel,
  ships,
  carrier,
  place,
  isAdmin,
  now,
  findCarrier,
  onClose,
  onShip,
  onCarrier,
  onCloseUp,
  narrow,
  min,
  onMin,
}: {
  sel: Sel
  ships: Ship[]
  carrier: Carrier | null
  place: { name: string; kind: string } | null
  isAdmin: boolean
  now: number
  findCarrier: (k: string) => Carrier | null
  narrow: boolean
  min: boolean
  onMin: (m: boolean) => void
  onClose: () => void
  onShip: (s: Ship) => void
  onCarrier: (k: string) => void
  onCloseUp?: () => void
}) {
  const one = sel?.type === 'ship' ? ships[0] : ships.length === 1 ? ships[0] : null
  const c = carrier
  const color = c ? KIND_COLOR[c.kind] : place ? PLACE_COLOR[place.kind] : '#38BDF8'
  const moving = c && (c.state === 'UNDERWAY' || c.nav === 'active' || /under way/i.test(c.nav || ''))
  const title =
    sel?.type === 'place' && place ? place.name : c && sel?.type === 'carrier' ? c.name : one ? one.reference : ''
  const kindLabel =
    sel?.type === 'place' && place
      ? PLACE_LABEL[placeKind(place.kind, place.name)] || ''
      : c && sel?.type === 'carrier'
        ? KIND_LABEL[c.kind]
        : 'Shipment'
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
            {kindLabel.toUpperCase()}
          </span>
          {(one?.is_sample || c?.is_sample) && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: '#F59E0B',
                border: '1px solid #F59E0B',
                borderRadius: 3,
                padding: '0 5px',
              }}
            >
              SAMPLE
            </span>
          )}
          <span style={{ flex: 1 }} />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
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
          {title}
        </div>
        {one?.acid && (
          <div style={{ marginTop: 4, fontSize: 12, color: 'var(--byk-sub)' }}>
            ACID{' '}
            <span
              translate="no"
              style={{ fontFamily: mono, color: 'var(--byk-text)', fontSize: 13, letterSpacing: '0.04em' }}
            >
              {one.acid}
            </span>
          </div>
        )}
        {onCloseUp && (sel?.type !== 'ship' || one?.lat != null) && (
          <button
            type="button"
            onClick={onCloseUp}
            style={{
              marginTop: 10,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              border: 'none',
              borderRadius: 7,
              padding: '7px 12px',
              cursor: 'pointer',
              fontFamily: font,
              fontSize: 12,
              fontWeight: 700,
              background: color,
              color: '#06080D',
            }}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4.3-4.3M11 8v6M8 11h6" />
            </svg>
            Close-up view
          </button>
        )}
      </div>
      <div
        style={{ overflowY: 'auto', padding: '10px 14px 14px', flex: 1, display: narrow && min ? 'none' : undefined }}
      >
        {/* carrier block */}
        {c && (
          <div
            style={{
              marginBottom: 12,
              padding: 10,
              borderRadius: 8,
              background: color + '14',
              border: `1px solid ${color}44`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill={c.kind === 'FLIGHT' ? color : 'none'}
                stroke={color}
                strokeWidth={c.kind === 'FLIGHT' ? 0.6 : 2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={ICON[c.kind]} />
              </svg>
              <button
                type="button"
                onClick={() => onCarrier(c.key)}
                translate="no"
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: 'var(--byk-text)',
                  fontWeight: 700,
                  fontSize: 14,
                  cursor: 'pointer',
                  fontFamily: font,
                }}
              >
                {c.name}
              </button>
              <span style={{ flex: 1 }} />
              <span style={{ fontSize: 11, color: moving ? '#22C55E' : 'var(--byk-sub)', fontWeight: 600 }}>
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
            </div>
            <div translate="no" style={{ fontSize: 13, color: 'var(--byk-text)', marginTop: 6 }}>
              {c.from || c.from_code} → {c.to || c.to_code}
            </div>
            {c.progress != null && moving && (
              <div
                style={{
                  marginTop: 6,
                  height: 6,
                  borderRadius: 3,
                  background: 'var(--byk-border)',
                  overflow: 'hidden',
                }}
              >
                <div style={{ width: `${Math.round(c.progress * 100)}%`, height: '100%', background: color }} />
              </div>
            )}
            <div
              style={{
                display: 'flex',
                gap: 12,
                flexWrap: 'wrap',
                marginTop: 6,
                fontSize: 12,
                color: 'var(--byk-sub)',
              }}
            >
              {c.progress != null && moving && (
                <span>
                  <span translate="no">{Math.round(c.progress * 100)}%</span> done
                </span>
              )}
              {c.speed_kmh != null && moving && (
                <span>
                  Speed{' '}
                  <span translate="no">
                    {c.kind === 'VESSEL' ? `${fmtNum(c.speed_kmh / 1.852, 1)} kn` : `${fmtNum(c.speed_kmh)} km/h`}
                  </span>
                </span>
              )}
              {c.altitude_m != null && c.altitude_m > 0 && (
                <span>
                  Altitude <span translate="no">{fmtNum(c.altitude_m)} m</span>
                </span>
              )}
              {c.heading != null && moving && (
                <span>
                  Heading <span translate="no">{fmtNum(c.heading)}°</span>
                </span>
              )}
              <span>
                ETA <span translate="no">{fmtDate(c.eta)}</span>
              </span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--byk-sub)', marginTop: 4 }}>
              Position{' '}
              <span translate="no">
                {c.lat.toFixed(3)}, {c.lon.toFixed(3)} · {fmtDate(c.position_at)}
              </span>
            </div>
          </div>
        )}

        {/* list of shipments in a group */}
        {!one && ships.length > 0 && (
          <div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.06em',
                color: 'var(--byk-text)',
                margin: '2px 0 6px',
              }}
            >
              <span translate="no">{ships.length}</span> SHIPMENTS ON BOARD OR HERE
            </div>
            {ships.map(s => {
              const st = STATUS[s.status]
              return (
                <div
                  key={s.id}
                  onClick={() => onShip(s)}
                  role="button"
                  tabIndex={0}
                  className="byk-mm-row"
                  style={{
                    padding: '8px 8px',
                    border: '1px solid var(--byk-border)',
                    borderRadius: 7,
                    marginBottom: 6,
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span translate="no" style={{ fontWeight: 700, fontSize: 13, color: 'var(--byk-text)' }}>
                      {s.reference}
                    </span>
                    <span style={{ fontSize: 10, color: 'var(--byk-sub)' }}>{DIR_LABEL[s.direction]}</span>
                    <span style={{ flex: 1 }} />
                    <span
                      title={CAT[catOf(s, now)].label}
                      style={{ width: 8, height: 8, borderRadius: '50%', background: CAT[catOf(s, now)].color }}
                    />
                    <span style={{ fontSize: 11, color: st?.color, fontWeight: 600 }}>{st?.label || s.status}</span>
                  </div>
                  {s.acid && (
                    <div style={{ fontFamily: mono, fontSize: 11, color: 'var(--byk-sub)' }}>
                      ACID <span translate="no">{s.acid}</span>
                    </div>
                  )}
                  {(s.cx?.hold || (s.cx?.docs || []).some(d => d.state === 'MISSING')) && (
                    <div style={{ fontSize: 11, color: '#EF4444', fontWeight: 600 }}>
                      {s.cx?.hold ? 'Customs hold' : 'Documents missing'}
                    </div>
                  )}
                  <div translate="no" style={{ fontSize: 12, color: 'var(--byk-sub)' }}>
                    {s.goods}
                    {isAdmin && s.company ? ` · ${s.company}` : ''}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* one shipment */}
        {one && (
          <ShipCard
            key={one.id}
            s={one}
            carrier={c || (one.carrier_key ? findCarrier(one.carrier_key) : null)}
            isAdmin={isAdmin}
            now={now}
            onCarrier={onCarrier}
          />
        )}
      </div>
    </div>
  )
}
