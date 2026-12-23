import { font } from '../../lib/mapLib'
import type { MyMap } from '../useMyMap'

const KPIS = [
  ['IN_TRANSIT', 'In transit', '#38BDF8'],
  ['CUSTOMS', 'At customs', '#F59E0B'],
  ['DELAYED', 'Delayed', '#EF4444'],
  ['HOLD', 'Missing documents', '#F43F5E'],
  ['ARRIVING', 'Arriving in 7 days', '#22C55E'],
  ['FREE_DAYS', 'Free days ending', '#EF4444'],
  ['STORAGE', 'In storage', '#A855F7'],
  ['DELIVERED_WEEK', 'Delivered this week', '#818CF8'],
] as const
/** A count above zero is shown in its colour */
const ALERTS: string[] = ['DELAYED', 'HOLD', 'FREE_DAYS']

/** Counts; a click shows only those shipments */
export function KpiTiles({ m }: { m: MyMap }) {
  const { narrow } = m
  return (
    <div
      className="byk-mm-scroll"
      style={
        narrow
          ? { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, flexShrink: 0 }
          : { display: 'flex', gap: 8, overflowX: 'auto', flexShrink: 0 }
      }
    >
      {KPIS.map(k => (
        <Kpi key={k[0]} kpi={k} m={m} />
      ))}
    </div>
  )
}

function Kpi({ kpi: [k, label, c], m }: { kpi: (typeof KPIS)[number]; m: MyMap }) {
  const { kpi, setKpi, kpiCounts, narrow } = m
  const on = kpi === k
  const n = kpiCounts[k] || 0
  return (
    <button
      type="button"
      onClick={() => setKpi(on ? '' : k)}
      aria-pressed={on}
      style={{
        flex: narrow ? undefined : '1 1 0',
        minWidth: 0,
        textAlign: 'start',
        cursor: 'pointer',
        fontFamily: font,
        borderRadius: 9,
        padding: narrow ? '6px 10px' : '8px 12px',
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
          fontSize: narrow ? 18 : 22,
          fontWeight: 800,
          color: n > 0 && ALERTS.includes(k) ? c : 'var(--byk-text)',
          lineHeight: 1.1,
        }}
      >
        {n}
      </div>
      <div
        style={{
          fontSize: 11,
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
