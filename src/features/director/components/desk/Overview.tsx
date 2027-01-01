'use client'
import Link from '@/shared/lib/nav'
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import type { DirectorDeskState } from '../../hooks/useDirectorDesk'
import { GOLD, card, lab, type Co } from '../directorShared'

function OrganizationCard({ c, m }: { c: Co; m: DirectorDeskState }) {
  return (
    <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        <div style={{ fontFamily: exo, fontSize: 17, fontWeight: 700, color: C.text }}>{c.name}</div>
        <div style={{ fontFamily: exo, fontSize: 12, color: C.sec, marginTop: 2 }}>
          <span>Logistics Manager</span>: {c.managers || '—'}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
        {(
          [
            ['EXTERNAL ORGANIZATIONS', c.partners],
            ['GOODS & SERVICES', c.items],
            ['PURCHASE ORDERS', c.purchase_orders],
            ['SALES ORDERS', c.sales_orders],
            ['OPEN SHIPMENTS', c.shipments_open],
            ['IN TRANSIT', c.in_transit],
          ] as [string, number][]
        ).map(([k, v]) => (
          <div key={k} style={{ background: C.bg, borderRadius: 8, padding: '8px 10px' }}>
            <div style={{ fontFamily: mono, fontSize: 18, fontWeight: 700, color: C.text }}>
              {Number(v || 0).toLocaleString()}
            </div>
            <div style={{ ...lab, fontSize: 10 }}>{k}</div>
          </div>
        ))}
      </div>
      {c.i_am_lm && <div style={{ ...lab, color: GOLD }}>YOU ARE ITS LOGISTICS MANAGER</div>}
      <Link href="/lm-ld" style={{ ...lab, color: GOLD, textDecoration: 'none' }}>
        LD/LM MANAGEMENT →
      </Link>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Btn small color={GOLD} disabled={m.busy} onClick={() => m.actAs(c.id)}>
          ACT AS ITS LOGISTICS MANAGER
        </Btn>
        <Link href="/my-map" style={{ ...lab, color: C.sec, alignSelf: 'center', textDecoration: 'none' }}>
          MY MAP →
        </Link>
      </div>
    </div>
  )
}

/** One card per organization: its Logistics Manager, its numbers, and acting for it. */
export function Overview({ m, cos }: { m: DirectorDeskState; cos: Co[] }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
      {cos
        .filter(c => !m.co || c.id === m.co)
        .map(c => (
          <OrganizationCard key={c.id} c={c} m={m} />
        ))}
    </div>
  )
}
