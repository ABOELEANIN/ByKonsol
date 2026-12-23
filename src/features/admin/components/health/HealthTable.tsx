'use client'
// The measures of one section of ENGINEERING HEALTH.
import { useT } from '@/infra/i18n/client'
import { Badge, C, Td, Th } from '@/shared/ui/kit'
import { healthText, trendLine, type Row, type State } from '../../lib/health'

const COLOR: Record<State, string> = {
  HIGH: C.red,
  MEDIUM: C.orange,
  LOW: C.amber,
  'NOT MEASURED': C.muted,
  'ON TARGET': C.green,
  INFORMATION: C.sec,
}
const number = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } as const
const day = (at: string | null) => at?.slice(0, 10) ?? '—'

export function StateBadge({ state }: { state: State }) {
  const t = useT()
  return <Badge color={COLOR[state]}>{t(state)}</Badge>
}

function Trend({ row }: { row: Row }) {
  const line = trendLine([...(row.trend ?? []), row.value])
  if (!line) return <>—</>
  return (
    <svg viewBox="0 0 100 20" width={90} height={18} aria-hidden="true" preserveAspectRatio="none">
      <polyline points={line} fill="none" stroke={COLOR[row.state]} strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export function HealthTable({ title, rows }: { title: string; rows: Row[] }) {
  const t = useT()
  return (
    // reachable with the keyboard, because it scrolls sideways on a narrow window
    <div role="region" aria-label={title} tabIndex={0} style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <Th>{t('MEASURE')}</Th>
            <Th>{t('CURRENT VALUE')}</Th>
            <Th>{t('TARGET')}</Th>
            <Th>{t('PREVIOUS VALUE')}</Th>
            <Th>{t('TREND')}</Th>
            <Th>{t('SEVERITY')}</Th>
            <Th>{t('MEASURED ON')}</Th>
            <Th>{t('SOURCE')}</Th>
            <Th>{t('REMEDIATION')}</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.key}>
              <Td>{t(r.name)}</Td>
              <Td style={{ ...number, fontWeight: 600 }}>
                {r.value == null ? t('NOT MEASURED') : <span className="byk-ltr">{healthText(r.unit, r.value)}</span>}
              </Td>
              <Td style={number}>
                {r.target == null ? (
                  '—'
                ) : (
                  <span className="byk-ltr">
                    {r.target === 0 || (r.unit === '%' && r.target === 100) ? '' : r.best === 'high' ? '≥ ' : '≤ '}
                    {healthText(r.unit, r.target)}
                  </span>
                )}
              </Td>
              <Td style={number}>
                <span className="byk-ltr">
                  {healthText(r.unit, r.previous)}
                  {r.previous_on && ` (${r.previous_on})`}
                </span>
              </Td>
              <Td>
                <Trend row={r} />
              </Td>
              <Td>
                <StateBadge state={r.state} />
              </Td>
              <Td style={number}>{day(r.measured_at)}</Td>
              <Td>{t(r.source)}</Td>
              <Td>{r.state === 'ON TARGET' || !r.step ? '—' : t(r.step)}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
