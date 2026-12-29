import { font } from '../../lib/mapLib'
import type { MyMap } from '../useMyMap'

/** How the globe is moved */
export function MoveHint({ m }: { m: MyMap }) {
  const { sel, inCloseUp, listOpen, home } = m
  return (
    <div
      style={{
        position: 'absolute',
        zIndex: 999,
        ...(sel && !inCloseUp
          ? { top: 10, insetInlineStart: listOpen ? 312 : 56 }
          : { bottom: 24, insetInlineEnd: inCloseUp ? 382 : 12 }),
        background: 'rgba(255,255,255,.88)',
        color: '#334155',
        borderRadius: 6,
        padding: '4px 9px',
        fontSize: 11,
        pointerEvents: 'none',
        maxWidth: 380,
      }}
    >
      {inCloseUp
        ? 'Drag to turn, scroll to zoom, click a cargo unit to see its details'
        : sel
          ? 'Double-click it or keep zooming in for a close-up'
          : home
            ? 'Drag to move, right-drag to tilt and turn, scroll to zoom, double-click a pin for its details'
            : 'Drag to move, right-drag to tilt and turn, scroll to zoom'}
    </div>
  )
}

/** The way back from a close-up, and what is looked at */
export function CloseUpBar({ name, narrow, onBack }: { name: string; narrow: boolean; onBack: () => void }) {
  return (
    <div
      style={{
        position: 'absolute',
        zIndex: 1000,
        top: 10,
        insetInlineStart: narrow ? 10 : 12,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        flexWrap: 'wrap',
        maxWidth: narrow ? 'calc(100% - 64px)' : 'calc(100% - 420px)',
      }}
    >
      <button
        type="button"
        onClick={onBack}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          border: 'none',
          borderRadius: 8,
          padding: '7px 12px',
          cursor: 'pointer',
          fontFamily: font,
          fontSize: 12,
          fontWeight: 700,
          background: '#0EA5E9',
          color: '#fff',
          boxShadow: '0 2px 8px rgba(0,0,0,.25)',
        }}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ transform: 'scaleX(var(--byk-flip, 1))' }}
        >
          <path d="M15 18l-6-6 6-6" />
        </svg>
        Back to map
      </button>
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          background: 'rgba(255,255,255,.92)',
          borderRadius: 8,
          padding: '6px 11px',
          boxShadow: '0 2px 8px rgba(0,0,0,.2)',
          color: '#0F172A',
          fontSize: 13,
        }}
      >
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', color: '#0EA5E9' }}>CLOSE-UP</span>
        <b
          translate="no"
          style={{
            maxWidth: narrow ? 'calc(100vw - 190px)' : undefined,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {name}
        </b>
      </span>
    </div>
  )
}

/** The search while the map covers the whole window */
export function FullSearch({ m }: { m: MyMap }) {
  const { q, setQ, narrow } = m
  return (
    <div
      data-over-map=""
      style={
        narrow
          ? { position: 'absolute', zIndex: 1000, top: 10, insetInlineStart: 10, insetInlineEnd: 110 }
          : {
              position: 'absolute',
              zIndex: 1000,
              top: 10,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 'min(420px, calc(100% - 360px))',
              minWidth: 200,
            }
      }
    >
      <input
        value={q}
        onChange={e => setQ(e.target.value)}
        type="search"
        aria-label="Search"
        placeholder={
          narrow
            ? 'Search'
            : 'Search PO, SO, goods, ACID, UCRD, reference, vessel, flight, container, B/L, external organization or port'
        }
        style={{
          width: '100%',
          boxSizing: 'border-box',
          ...(narrow ? { height: 44, minHeight: 44 } : {}),
          background: 'rgba(255,255,255,.95)',
          color: '#0F172A',
          border: 'none',
          borderRadius: 8,
          padding: '8px 12px',
          fontFamily: font,
          fontSize: 13,
          outline: 'none',
          boxShadow: '0 2px 8px rgba(0,0,0,.25)',
        }}
      />
    </div>
  )
}

export function MapNote({ m }: { m: MyMap }) {
  const { note, narrow, listOpen, full } = m
  return (
    <div
      style={{
        position: 'absolute',
        zIndex: 1000,
        top: narrow ? (full ? 106 : 60) : 46,
        insetInlineStart: narrow ? 10 : listOpen ? 312 : 12,
        background: '#FEF3C7',
        color: '#92400E',
        borderRadius: 6,
        padding: '5px 10px',
        fontSize: 12,
      }}
    >
      {note}
    </div>
  )
}
