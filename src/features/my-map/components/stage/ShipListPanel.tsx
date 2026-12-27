import { FromTo } from '@/shared/ui/FromTo'
import { asButton } from '../../lib/asButton'
import { DIR_LABEL, font, mono, type Ship, numberOf } from '../../lib/mapLib'
import { findText, foundFor } from '../../lib/orderSearch'
import { statusOf } from '../../lib/shipCard'
import { PortDaysLine } from '../ship/ShipPortDays'
import type { MyMap } from '../useMyMap'

/** The list of shipments beside the map; on a phone it covers the map */
export function ShipListPanel({ m }: { m: MyMap }) {
  const { narrow, data, listShips: ships } = m
  return (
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
      <ListHead m={m} />
      <div style={{ overflowY: 'auto', flex: 1 }}>
        {!data && <div style={{ padding: 16, fontSize: 13, color: 'var(--byk-sub)' }}>Loading…</div>}
        {data && !ships.length && (
          <div style={{ padding: 16, fontSize: 13, color: 'var(--byk-sub)' }}>
            {m.searchPending ? 'Searching…' : 'No shipments match.'}
          </div>
        )}
        {ships.map(s => (
          <ShipRow key={s.id} s={s} m={m} />
        ))}
      </div>
    </div>
  )
}

function ListHead({ m }: { m: MyMap }) {
  const { narrow, listShips: ships, total, resetView, setListOpen } = m
  return (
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
  )
}

function ShipRow({ s, m }: { s: Ship; m: MyMap }) {
  const { sel, selShips, narrow, admin, focusShip, setListOpen, nowMs } = m
  const st = statusOf(s)
  const active = sel?.type === 'ship' ? sel.id === s.id : selShips.some(x => x.id === s.id)
  return (
    <div
      className="byk-mm-row"
      {...asButton(() => {
        focusShip(s)
        if (narrow) setListOpen(false)
      })}
      style={{
        padding: '9px 12px',
        borderBottom: '1px solid var(--byk-border)',
        cursor: 'pointer',
        background: active ? 'rgba(18,154,241,.12)' : undefined,
        borderInlineStart: `3px solid ${active ? st.color : 'transparent'}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span translate="no" style={{ fontSize: 13, fontWeight: 700, color: 'var(--byk-text)' }}>
          {numberOf(s)}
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
      {s.ucr && (
        <div style={{ fontFamily: mono, fontSize: 11, color: 'var(--byk-sub)', marginTop: 2 }}>
          <span>UCR</span> <span translate="no">{s.ucr}</span>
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
        {s.carrier_name || '—'} · <FromTo from={s.origin_code} to={s.dest_code} />
        {admin && s.company ? ` · ${s.company}` : ''}
      </div>
      <FoundOrders s={s} m={m} />
      <PortDaysLine s={s} now={nowMs} />
    </div>
  )
}

/** Why the search found this shipment: the orders or order lines that have the words */
function FoundOrders({ s, m }: { s: Ship; m: MyMap }) {
  const found = foundFor(s, m.orders)?.found || []
  return found.map(f => (
    <div
      key={`${f.kind}${f.no}${f.line ?? ''}`}
      translate="no"
      style={{ fontSize: 11, fontWeight: 600, color: 'var(--byk-text)', marginTop: 2, overflowWrap: 'anywhere' }}
    >
      {findText(f)}
    </div>
  ))
}

/** Opens the list again */
export function ShowList({ m }: { m: MyMap }) {
  const { narrow, full, view, listShips: ships, setListOpen } = m
  return (
    <button
      type="button"
      onClick={() => setListOpen(true)}
      data-over-map=""
      style={{
        position: 'absolute',
        zIndex: 1000,
        top: narrow && full ? 60 : 10,
        minHeight: 36,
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
  )
}
