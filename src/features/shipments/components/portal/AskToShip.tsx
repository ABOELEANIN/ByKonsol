import Link from '@/shared/lib/nav'
import { Sign } from '@/shared/ui/Sign'
import type { StartChoices } from '../../lib/goods'
import { font } from '../detail/look'

const orders = (choices: StartChoices, kind: 'PO' | 'SO') => choices[kind].parties.reduce((n, p) => n + p.orders, 0)
const count = (label: string, n: number) =>
  n > 0 && (
    <span>
      <span>{label}</span>: <span translate="no">{n}</span>
    </span>
  )

/** MY PORTAL of a vendor or customer: approved orders issued to it wait to be shipped, and it asks for that itself (docs/adr/0044) */
export function AskToShip({ choices }: { choices: StartChoices | null }) {
  const [purchase, sales] = choices ? [orders(choices, 'PO'), orders(choices, 'SO')] : [0, 0]
  if (!purchase && !sales) return null
  return (
    <section
      aria-label="NEW SHIPPING REQUEST"
      style={{
        ...{ display: 'flex', gap: 16, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
        ...{ margin: '28px 32px 0', padding: '16px 20px', borderRadius: 10, fontFamily: font },
        ...{ background: 'var(--byk-surface)', border: '1px solid var(--byk-border)' },
      }}
    >
      <div>
        <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--byk-text)' }}>
          <Sign name="shipping-request" size={26} />{' '}
          <span>Goods of approved orders issued to your organization are ready to ship</span>
        </div>
        <div style={{ display: 'flex', gap: 16, fontSize: 13, color: 'var(--byk-dim)', marginTop: 4 }}>
          {count('Purchase orders', purchase)}
          {count('Sales orders', sales)}
        </div>
      </div>
      <Link
        href="/portal/requests/new"
        style={{
          ...{ background: '#129AF1', color: 'var(--byk-bg)', borderRadius: 7, padding: '12px 24px' },
          ...{ fontWeight: 900, fontSize: 13, letterSpacing: '0.03em', textDecoration: 'none' },
        }}
      >
        NEW SHIPPING REQUEST
      </Link>
    </section>
  )
}
