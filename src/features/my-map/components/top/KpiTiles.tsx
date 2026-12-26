import { font } from '../../lib/mapLib'
import type { MyMap } from '../useMyMap'

const KPIS = [
  ['IN_TRANSIT', 'In transit', '#129AF1'],
  ['CUSTOMS', 'At customs', '#F59E0B'],
  ['DELAYED', 'Delayed', '#EF4444'],
  ['HOLD', 'Missing documents', '#F43F5E'],
  ['ARRIVING', 'Arriving in 7 days', '#22C55E'],
  ['FREE_DAYS', 'Free days ending', '#EF4444'],
  ['STORAGE', 'In storage', '#8844F5'],
  ['DELIVERED_WEEK', 'Delivered this week', '#818CF8'],
] as const
/** A count above zero is shown in its colour */
const ALERTS: string[] = ['DELAYED', 'HOLD', 'FREE_DAYS']

/** Counts; a click shows only those shipments */
export function KpiTiles({ m }: { m: MyMap }) {
  const { narrow } = m
  return (
    <div
      className="byk-mm-scroll byk-keepgrid"
      style={
        narrow
          ? { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(60px, 1fr))', gap: 6, flexShrink: 0 }
          : { display: 'flex', gap: 8, overflowX: 'auto', flexShrink: 0 }
      }
    >
      {KPIS.map(k => (
        <Kpi key={k[0]} kpi={k} m={m} />
      ))}
    </div>
  )
}

/** On a phone two rows of four small tiles, so that the map is seen below them */
const PHONE = { box: { paddingBlock: '6px', paddingInline: '9px 6px' }, count: 18, name: 10.5 }
const WIDE = { box: { flex: '1 1 0', padding: '8px 12px' }, count: 22, name: 11 }

function Kpi({ kpi: [k, label, c], m }: { kpi: (typeof KPIS)[number]; m: MyMap }) {
  const { kpi, setKpi, kpiCounts, narrow } = m
  const on = kpi === k
  const size = narrow ? PHONE : WIDE
  const n = kpiCounts[k] || 0
  return (
    <button
      type="button"
      onClick={() => setKpi(on ? '' : k)}
      aria-pressed={on}
      style={{
        ...size.box,
        minWidth: 0,
        textAlign: 'start',
        cursor: 'pointer',
        fontFamily: font,
        borderRadius: 9,
        border: `1px solid ${on ? c : 'var(--byk-border)'}`,
        background: on ? c + '1F' : 'var(--byk-surface)',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <span style={{ position: 'absolute', insetInlineStart: 0, top: 0, bottom: 0, width: 3, background: c }} />
      <div
        translate="no"
        style={{
          fontSize: size.count,
          fontWeight: 800,
          color: n > 0 && ALERTS.includes(k) ? c : 'var(--byk-text)',
          lineHeight: 1.1,
        }}
      >
        {n}
      </div>
      <div
        style={{
          fontSize: size.name,
          color: on ? c : 'var(--byk-sub)',
          fontWeight: on ? 700 : 500,
          lineHeight: 1.2,
        }}
      >
        {label}
      </div>
    </button>
  )
}
