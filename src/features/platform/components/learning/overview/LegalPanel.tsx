import Link from '@/shared/lib/nav'
import { Badge, Btn, C, Empty, Panel, exo, mono } from '@/shared/ui/kit'
import { legalLine, type LegalUpdate } from '../../../lib/aiManager'

function UpdateRow({ u, onShipments }: { u: LegalUpdate; onShipments: () => void }) {
  return (
    <div
      style={{
        padding: '12px 16px',
        borderBottom: `1px solid ${C.border}`,
        display: 'flex',
        gap: 14,
        alignItems: 'center',
        flexWrap: 'wrap',
      }}
    >
      <div style={{ flex: '1 1 320px' }}>
        <div style={{ fontFamily: exo, fontSize: 14, color: C.text }}>{u.title}</div>
        <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginTop: 3 }}>{legalLine(u)}</div>
        {u.summary && <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 4 }}>{u.summary}</div>}
        <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
          {(u.module_codes.length ? u.module_codes : ['ALL MODULES']).map(m => (
            <Badge key={m} color={C.indigo}>
              {m}
            </Badge>
          ))}
          {u.organization_ids.length > 0 && <Badge color={C.purple}>{u.organization_ids.length} ORGANIZATIONS</Badge>}
          {u.rule_tags.map(t => (
            <Badge key={t}>{t}</Badge>
          ))}
        </div>
      </div>
      <Badge color={u.open_flags ? C.amber : C.green}>
        {u.open_flags} OPEN / {u.total_flags} FLAGGED
      </Badge>
      {u.total_flags > 0 && (
        <Btn small variant="ghost" onClick={onShipments}>
          SHIPMENTS
        </Btn>
      )}
    </div>
  )
}

/** The laws and circulars that were logged, with the shipments they touch */
export function LegalPanel({
  legal,
  onAdd,
  onShipments,
}: {
  legal: LegalUpdate[]
  onAdd: () => void
  onShipments: (u: LegalUpdate) => void
}) {
  return (
    <Panel
      title="LEGAL & REGULATORY UPDATES"
      right={
        <span style={{ display: 'flex', gap: 8 }}>
          <Link href="/platform/learning/legal" style={{ textDecoration: 'none' }}>
            <Btn small variant="ghost">
              OPEN LEGAL INTELLIGENCE
            </Btn>
          </Link>
          <Btn small onClick={onAdd}>
            LOG AN UPDATE
          </Btn>
        </span>
      }
    >
      {legal.length === 0 ? (
        <Empty>NO UPDATES LOGGED · LOG A NEW CBE CIRCULAR, DECREE OR LAW AMENDMENT</Empty>
      ) : (
        legal.map(u => <UpdateRow key={u.id} u={u} onShipments={() => onShipments(u)} />)
      )}
    </Panel>
  )
}
