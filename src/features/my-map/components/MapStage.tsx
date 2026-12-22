'use client'
import type { MyMap } from './useMyMap'
import { STATUS, DIR_LABEL, font, mono } from '../lib/mapLib'
import MapControls from './MapControls'
import MapOverlays from './MapOverlays'

export default function MapStage({ m }: { m: MyMap }) {
  const {
    sel,
    listOpen,
    setListOpen,
    view,
    w3Ready,
    full,
    wrapH,
    narrow,
    data,
    admin,
    wrapRef,
    w3El,
    mapEl,
    sat,
    satBusy,
    satEl,
    ships,
    selShips,
    inCloseUp,
    focusShip,
    resetView,
    total,
  } = m
  return (
    <>
      {/* map + panels */}
      <div
        ref={wrapRef}
        className="byk-mapwrap"
        style={
          full === 'css'
            ? {
                position: 'fixed',
                inset: 0,
                zIndex: 9999,
                display: 'flex',
                overflow: 'hidden',
                background: 'var(--byk-bg)',
              }
            : {
                position: 'relative',
                flexShrink: 0,
                height: full === 'api' ? '100%' : wrapH || 'calc(100vh - 250px)',
                borderRadius: full ? 0 : 10,
                overflow: 'hidden',
                border: full ? 'none' : '1px solid var(--byk-border)',
                display: 'flex',
                background: 'var(--byk-bg)',
              }
        }
      >
        {/* list */}
        {listOpen && !inCloseUp && (
          <div
            style={
              narrow
                ? {
                    position: 'absolute',
                    inset: 0,
                    zIndex: 1003,
                    background: 'var(--byk-surface)',
                    display: 'flex',
                    flexDirection: 'column',
                    minHeight: 0,
                  }
                : {
                    width: 300,
                    flexShrink: 0,
                    background: 'var(--byk-surface)',
                    borderInlineEnd: '1px solid var(--byk-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    minHeight: 0,
                  }
            }
          >
            <div
              style={{
                padding: '10px 12px',
                borderBottom: '1px solid var(--byk-border)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--byk-text)' }}>
                SHIPMENTS
              </span>
              <span style={{ fontSize: 12, color: 'var(--byk-sub)' }}>
                <span translate="no">{ships.length}</span> / <span translate="no">{total}</span>
              </span>
              <span style={{ flex: 1 }} />
              <button
                type="button"
                onClick={resetView}
                title="Show all"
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
                Show all
              </button>
              {narrow ? (
                <button
                  type="button"
                  onClick={() => setListOpen(false)}
                  style={{
                    background: '#0EA5E9',
                    border: 'none',
                    color: '#fff',
                    borderRadius: 6,
                    cursor: 'pointer',
                    fontFamily: font,
                    fontSize: 12,
                    fontWeight: 700,
                    padding: '5px 10px',
                  }}
                >
                  Map
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setListOpen(false)}
                  aria-label="Hide list"
                  style={{
                    minWidth: 24,
                    minHeight: 24,
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--byk-sub)',
                    cursor: 'pointer',
                    fontSize: 16,
                  }}
                >
                  ‹
                </button>
              )}
            </div>
            <div style={{ overflowY: 'auto', flex: 1 }}>
              {!data && <div style={{ padding: 16, fontSize: 13, color: 'var(--byk-sub)' }}>Loading…</div>}
              {data && !ships.length && (
                <div style={{ padding: 16, fontSize: 13, color: 'var(--byk-sub)' }}>No shipments match.</div>
              )}
              {ships.map(s => {
                const st = STATUS[s.status] || { label: s.status, color: '#94A3B8' }
                const active = sel?.type === 'ship' ? sel.id === s.id : selShips.some(x => x.id === s.id)
                return (
                  <div
                    key={s.id}
                    className="byk-mm-row"
                    onClick={() => {
                      focusShip(s)
                      if (narrow) setListOpen(false)
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter') focusShip(s)
                    }}
                    style={{
                      padding: '9px 12px',
                      borderBottom: '1px solid var(--byk-border)',
                      cursor: 'pointer',
                      background: active ? 'rgba(56,189,248,.12)' : undefined,
                      borderInlineStart: `3px solid ${active ? st.color : 'transparent'}`,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span translate="no" style={{ fontSize: 13, fontWeight: 700, color: 'var(--byk-text)' }}>
                        {s.reference}
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          color: 'var(--byk-sub)',
                          border: '1px solid var(--byk-border)',
                          borderRadius: 3,
                          padding: '0 4px',
                        }}
                      >
                        {DIR_LABEL[s.direction]}
                      </span>
                      <span style={{ flex: 1 }} />
                      <span style={{ fontSize: 11, color: st.color, fontWeight: 600 }}>{st.label}</span>
                    </div>
                    {s.acid && (
                      <div style={{ fontFamily: mono, fontSize: 11, color: 'var(--byk-sub)', marginTop: 2 }}>
                        <span>ACID</span> <span translate="no">{s.acid}</span>
                      </div>
                    )}
                    <div
                      translate="no"
                      style={{
                        fontSize: 12,
                        color: 'var(--byk-sub)',
                        marginTop: 2,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {s.carrier_name || '—'} · {s.origin_code} → {s.dest_code}
                      {admin && s.company ? ` · ${s.company}` : ''}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
        {!listOpen && !inCloseUp && (
          <button
            type="button"
            onClick={() => setListOpen(true)}
            style={{
              position: 'absolute',
              zIndex: 1000,
              top: narrow && full ? 54 : 10,
              insetInlineStart: narrow && view === '3D' ? 10 : 56,
              background: 'var(--byk-surface)',
              color: 'var(--byk-text)',
              border: '1px solid var(--byk-border)',
              borderRadius: 6,
              padding: '6px 10px',
              fontFamily: font,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            SHIPMENTS <span translate="no">{ships.length}</span>
          </button>
        )}

        {view === '2D' ? (
          <div ref={mapEl} dir="ltr" style={{ flex: 1, minWidth: 0, height: '100%' }} />
        ) : (
          <div
            ref={w3El}
            dir="ltr"
            style={{ position: 'relative', flex: 1, minWidth: 0, height: '100%', background: '#9BDCF5' }}
          >
            {!w3Ready && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#0F3B57',
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                Loading the 3D world…
              </div>
            )}
            {sat && (
              <div
                ref={satEl}
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 5,
                  background: '#020617',
                  display: inCloseUp ? 'none' : 'block',
                }}
              />
            )}
            {sat && satBusy && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 6,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#E2E8F0',
                  fontSize: 14,
                  fontWeight: 600,
                  pointerEvents: 'none',
                }}
              >
                Loading satellite pictures…
              </div>
            )}
          </div>
        )}

        <MapControls m={m} />
        <MapOverlays m={m} />
      </div>
    </>
  )
}
