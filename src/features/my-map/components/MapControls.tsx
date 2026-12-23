'use client'
import type { MyMap } from './useMyMap'
import { font } from '../lib/mapLib'

/** Name of the full screen button, and the mark useFullOnFirstClick looks for */
const fullButton = (name: string) => ({ 'aria-label': name, title: name, 'data-full-toggle': '' })

export default function MapControls({ m }: { m: MyMap }) {
  const {
    sel,
    setSel,
    view,
    w3Ready,
    flows,
    full,
    narrow,
    mapOpt,
    setMapOpt,
    cxLayer,
    setCxLayer,
    colorBy,
    setColorBy,
    replayOn,
    multi,
    w3Ref,
    vbtn,
    home,
    pickCc,
    setPickCc,
    portKinds,
    setPortKinds,
    countries,
    toggleReplay,
    cxMissing,
    toggleFull,
    toggleFlows,
    inCloseUp,
  } = m
  return (
    <>
      {/* view switch and 3D controls */}
      <div
        style={{
          position: 'absolute',
          zIndex: 1000,
          top: 10,
          insetInlineEnd: narrow ? 10 : sel || inCloseUp ? 372 : 12,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 6,
        }}
      >
        {multi && !inCloseUp && (!narrow || mapOpt) && (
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
            <span
              style={{ fontSize: 10, fontWeight: 700, color: '#64748B', padding: '0 6px', letterSpacing: '0.06em' }}
            >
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
        )}
        {view === '3D' && w3Ready && !inCloseUp && countries.length > 0 && (!narrow || mapOpt) && (
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              background: 'rgba(255,255,255,.92)',
              borderRadius: 8,
              padding: '3px 4px 3px 8px',
              boxShadow: '0 2px 8px rgba(0,0,0,.2)',
              fontSize: 11,
              fontWeight: 700,
              color: '#64748B',
            }}
          >
            <span>Country</span>
            <select
              translate="no"
              value={home?.cc || pickCc}
              onChange={e => {
                setSel(null)
                setPickCc(e.target.value === home?.home ? '' : e.target.value)
              }}
              aria-label="Country"
              style={{
                border: '1px solid #CBD5E1',
                borderRadius: 6,
                padding: '3px 6px',
                fontFamily: font,
                fontSize: 12,
                fontWeight: 600,
                color: '#0F172A',
                background: '#fff',
                maxWidth: narrow ? 150 : 210,
                cursor: 'pointer',
              }}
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
        )}
        {view === '3D' &&
          w3Ready &&
          !inCloseUp &&
          home &&
          home.ports.length > 0 &&
          (!narrow || mapOpt) &&
          (() => {
            const PK = (
              [
                ['S', '#1D4ED8', 'Sea port'],
                ['A', '#16A34A', 'Airport'],
                ['D', '#FFFFFF', 'Dry port'],
                ['W', '#0891B2', 'Inland waterway'],
                ['B', '#B91C1C', 'Border crossing'],
                ['M', '#7C3AED', 'Multimodal terminal'],
              ] as const
            ).filter(([k]) => home.ports.some(p => p.kind === k))
            const all = PK.map(([k]) => k as string)
            const on = portKinds ? all.filter(k => portKinds.includes(k)) : all
            const put = (next: string[] | null) => {
              const v = next && next.length === all.length ? null : next
              setPortKinds(v)
              w3Ref.current?.setPortKinds(v)
            }
            const row = {
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              padding: '4px 6px',
              borderRadius: 5,
              cursor: 'pointer',
              whiteSpace: 'nowrap' as const,
              color: '#0F172A',
              fontWeight: 600,
              fontSize: 12,
            }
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
                  <label style={row}>
                    <input type="checkbox" checked={!portKinds} onChange={() => put(portKinds ? null : [])} />
                    <span>All</span>
                  </label>
                  <div style={{ height: 1, background: '#E2E8F0', margin: '3px 0' }} />
                  {PK.map(([k, col, t]) => (
                    <label key={k} style={row}>
                      <input
                        type="checkbox"
                        checked={on.includes(k)}
                        onChange={() => put(on.includes(k) ? on.filter(x => x !== k) : on.concat(k))}
                      />
                      <span
                        style={{
                          width: 11,
                          height: 11,
                          borderRadius: '50%',
                          background: col,
                          border: '1.5px solid #fff',
                          boxShadow: '0 0 0 1px ' + (col === '#FFFFFF' ? '#64748B' : col),
                          flex: '0 0 auto',
                        }}
                      />
                      <span>{t}</span>
                    </label>
                  ))}
                </div>
              </details>
            )
          })()}
        <div style={{ display: 'inline-flex', gap: narrow ? 4 : 6, order: narrow ? -1 : undefined }}>
          {narrow && !inCloseUp && (multi || (view === '3D' && w3Ready)) && (
            <button
              type="button"
              onClick={() => setMapOpt(o => !o)}
              aria-pressed={mapOpt}
              aria-label="Settings"
              title="Settings"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: 'none',
                borderRadius: 8,
                padding: '6px 8px',
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(0,0,0,.2)',
                background: mapOpt ? '#0369A1' : 'rgba(255,255,255,.92)',
                color: mapOpt ? '#fff' : '#1E293B',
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
                <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
                <circle cx="16" cy="6" r="2" />
                <circle cx="10" cy="12" r="2" />
                <circle cx="18" cy="18" r="2" />
              </svg>
            </button>
          )}
          {!inCloseUp && (
            <button
              type="button"
              onClick={toggleFlows}
              aria-pressed={flows}
              title={flows ? 'Hide routes' : 'Show routes'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                border: 'none',
                borderRadius: 8,
                padding: '6px 10px',
                cursor: 'pointer',
                fontFamily: font,
                fontSize: 12,
                fontWeight: 700,
                background: flows ? '#0369A1' : 'rgba(255,255,255,.92)',
                color: flows ? '#fff' : '#1E293B',
                boxShadow: '0 2px 8px rgba(0,0,0,.2)',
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
                <path d="M4 18c4 0 4-12 8-12s4 12 8 12" />
                <path d="M17 15l3 3-3 3" />
              </svg>
              {narrow ? null : 'Routes'}
            </button>
          )}
          {!inCloseUp && (
            <button
              type="button"
              onClick={toggleReplay}
              aria-pressed={replayOn}
              title="Timeline replay"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                border: 'none',
                borderRadius: 8,
                padding: '6px 10px',
                cursor: 'pointer',
                fontFamily: font,
                fontSize: 12,
                fontWeight: 700,
                boxShadow: '0 2px 8px rgba(0,0,0,.2)',
                background: replayOn ? '#FACC15' : 'rgba(255,255,255,.92)',
                color: replayOn ? '#422006' : '#1E293B',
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
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5M12 7v5l3 2" />
              </svg>
              {narrow ? null : 'Replay'}
            </button>
          )}
          {!inCloseUp && (
            <button
              type="button"
              onClick={() => setCxLayer(v => !v)}
              aria-pressed={cxLayer}
              title="Customs and documents"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                border: 'none',
                borderRadius: 8,
                padding: '6px 10px',
                cursor: 'pointer',
                fontFamily: font,
                fontSize: 12,
                fontWeight: 700,
                boxShadow: '0 2px 8px rgba(0,0,0,.2)',
                background: cxLayer ? '#F59E0B' : 'rgba(255,255,255,.92)',
                color: cxLayer ? '#422006' : '#1E293B',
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
                <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
                <path d="M14 3v6h6M8 13h8M8 17h5" />
              </svg>
              {narrow ? null : 'Customs'}
              {cxMissing > 0 && (
                <span
                  translate="no"
                  style={{
                    minWidth: 16,
                    height: 16,
                    borderRadius: 8,
                    background: '#EF4444',
                    color: '#fff',
                    fontSize: 10,
                    fontWeight: 800,
                    lineHeight: '16px',
                    padding: '0 4px',
                  }}
                >
                  {cxMissing}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={toggleFull}
            {...fullButton(full ? 'Exit full screen' : 'Full screen')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: 'none',
              borderRadius: 8,
              width: 32,
              height: 30,
              cursor: 'pointer',
              background: 'rgba(255,255,255,.92)',
              color: '#334155',
              boxShadow: '0 2px 8px rgba(0,0,0,.2)',
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={full ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} />
            </svg>
          </button>
        </div>
        {view === '3D' && w3Ready && !inCloseUp && (
          <div
            style={{
              display: 'inline-flex',
              flexDirection: 'column',
              background: 'rgba(255,255,255,.92)',
              borderRadius: 8,
              boxShadow: '0 2px 8px rgba(0,0,0,.2)',
              overflow: 'hidden',
            }}
          >
            <button
              type="button"
              aria-label="Zoom in"
              title="Zoom in"
              onClick={() => w3Ref.current?.zoomBy(0.6)}
              style={{
                border: 'none',
                background: 'transparent',
                width: 32,
                height: 30,
                fontSize: 18,
                cursor: 'pointer',
                color: '#334155',
              }}
            >
              +
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              title="Zoom out"
              onClick={() => w3Ref.current?.zoomBy(1.6)}
              style={{
                border: 'none',
                borderTop: '1px solid #E2E8F0',
                background: 'transparent',
                width: 32,
                height: 30,
                fontSize: 18,
                cursor: 'pointer',
                color: '#334155',
              }}
            >
              −
            </button>
          </div>
        )}
        {view === '3D' && w3Ready && !inCloseUp && (
          <div
            style={{
              display: 'inline-flex',
              flexDirection: 'column',
              background: 'rgba(255,255,255,.92)',
              borderRadius: 8,
              boxShadow: '0 2px 8px rgba(0,0,0,.2)',
              overflow: 'hidden',
            }}
          >
            {/* compass: turns with the map, click for north up */}
            <button
              type="button"
              aria-label="North up, reset the view"
              title="North up, reset the view"
              onClick={() => w3Ref.current?.resetView()}
              style={{ ...vbtn, borderTop: 'none' }}
            >
              <span
                ref={el => {
                  w3Ref.current?.setCompass(el)
                }}
                style={{
                  display: 'inline-flex',
                  width: 20,
                  height: 20,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24">
                  <path d="M12 2l4 10h-8z" fill="#DC2626" />
                  <path d="M12 22l-4-10h8z" fill="#94A3B8" />
                  <circle cx="12" cy="12" r="1.6" fill="#fff" />
                </svg>
              </span>
            </button>
            <button
              type="button"
              aria-label="Tilt the view"
              title="Tilt the view"
              onClick={() => w3Ref.current?.tiltBy(-12)}
              style={vbtn}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 18l6-9h6l6 9z" />
                <path d="M12 3v4M10 5l2 2 2-2" />
              </svg>
            </button>
            <button
              type="button"
              aria-label="View from above"
              title="View from above"
              onClick={() => w3Ref.current?.tiltBy(12)}
              style={vbtn}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="5" y="12" width="14" height="9" rx="1" />
                <path d="M12 2v7M9 6l3 3 3-3" />
              </svg>
            </button>
            {home && (
              <button
                type="button"
                aria-label="Back to my country"
                title="Back to my country"
                onClick={() => {
                  setSel(null)
                  if (pickCc && pickCc !== home.home) setPickCc('')
                  else w3Ref.current?.fitHome()
                }}
                style={vbtn}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 10.5 12 3l9 7.5" />
                  <path d="M5 9.5V21h14V9.5" />
                  <path d="M10 21v-6h4v6" />
                </svg>
              </button>
            )}
            {!narrow && (
              <button
                type="button"
                aria-label="Turn left"
                title="Turn left"
                onClick={() => w3Ref.current?.turnBy(-30)}
                style={vbtn}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5" />
                </svg>
              </button>
            )}
            {!narrow && (
              <button
                type="button"
                aria-label="Turn right"
                title="Turn right"
                onClick={() => w3Ref.current?.turnBy(30)}
                style={vbtn}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                  <path d="M21 3v5h-5" />
                </svg>
              </button>
            )}
          </div>
        )}
      </div>
    </>
  )
}
