import Link from '@/shared/lib/nav'
import { Card } from '@/shared/ui/register'
import { stepName, stepPage, stepsOf, teamName, type Steps } from '../lib/steps'

const line: React.CSSProperties = {
  ...{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', padding: '10px 16px', fontSize: 13 },
  ...{ color: 'var(--byk-sub)', borderBottom: '1px solid var(--byk-border)' },
}
/** What waits for somebody on one shipment; nothing when nothing waits */
export function ShipmentSteps({ steps, reference }: { steps: Steps | null; reference: string | null }) {
  const open = stepsOf(steps, reference)
  if (!open.length) return null
  return (
    <div style={{ marginBottom: 20 }}>
      <Card title="OPEN STEPS">
        {open.map((s, i) => (
          <div key={i} style={line}>
            <Link href={stepPage(s) ?? '/open-steps'} style={{ color: '#129AF1', fontWeight: 600, flex: '1 1 240px' }}>
              {stepName(s)}
            </Link>
            <span>{teamName(s.team)}</span>
            {s.due && <span translate="no">{s.due}</span>}
          </div>
        ))}
      </Card>
    </div>
  )
}
