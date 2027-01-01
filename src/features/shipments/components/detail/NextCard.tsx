'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { saidOf, TITLE, type AtCustoms, type Next } from '../../lib/next'
import { PlanFrame } from './EditCard'
import { ExportRecord } from './ExportRecord'
import { Moment, Shown } from './fields'
import { font } from './look'
import { ReleaseForm } from './ReleaseForm'
import { WarehouseWork } from './WarehouseWork'

const go: React.CSSProperties = { color: '#129AF1', fontFamily: font, fontSize: 14, fontWeight: 700 }
const row: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '6px 16px', fontFamily: font, fontSize: 14 }

/** What the customs module has of the shipment, and the way into it */
function CustomsView({ id, of }: { id: string; of: AtCustoms }) {
  if (of.release)
    return (
      <>
        <ReleaseForm key={of.release.at} id={id} r={of.release} state={of.state} />
        {of.release.export && of.state === 'DONE' && (
          <ExportRecord id={id} x={of.release.export} may={of.release.may} />
        )}
      </>
    )
  if (!of.on)
    return (
      <div style={row}>
        Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.
      </div>
    )
  return (
    <>
      {of.declarations.map(d => (
        <div key={d.id} style={{ ...row, borderBottom: '1px solid var(--byk-border)', padding: '10px 0' }}>
          <Link href={`/customs?declaration=${d.id}`} style={go}>
            {d.no ? <span translate="no">{d.no}</span> : 'DECLARATION WITHOUT A NUMBER'}
          </Link>
          <Shown value={d.status} words />
          <Moment at={d.released ?? d.lodged} />
        </div>
      ))}
      {of.goods_left && <div style={{ ...row, padding: '10px 0' }}>Goods are left without a declaration</div>}
      {(!of.declarations.length || of.goods_left) && of.state === 'OPEN' && (
        <Link href={`/customs?shipment=${id}`} style={go}>
          {of.module === 'FOU' ? 'START THE ECD' : 'START THE ICD'}
        </Link>
      )}
    </>
  )
}

/** STEP 5: FIN and FOU go to the customs module, LIN to the warehouse to unload, LOU to the warehouse to load */
export default function NextCard({ shipmentId, next }: { shipmentId: string; next: Next | null }) {
  const router = useRouter()
  if (!next) return null
  return (
    <PlanFrame id="shipment-next" title={TITLE[next.kind]}>
      {next.kind === 'CUSTOMS' ? (
        <>
          <div role="status" style={{ ...row, fontWeight: 700, marginBottom: 12 }}>
            {saidOf(next)}
          </div>
          <CustomsView id={shipmentId} of={next} />
          {next.unload && (
            <section
              aria-label="UNLOADING AFTER THE RELEASE"
              style={{ borderTop: '1px solid var(--byk-border)', marginTop: 18, paddingTop: 16 }}
            >
              <h3 style={{ fontFamily: font, fontSize: 12, margin: '0 0 12px' }}>UNLOADING AFTER THE RELEASE</h3>
              <WarehouseWork
                key={next.unload.state}
                id={shipmentId}
                first={next.unload}
                onDone={() => router.refresh()}
              />
            </section>
          )}
        </>
      ) : (
        <WarehouseWork key={next.state} id={shipmentId} first={next} onDone={() => router.refresh()} />
      )}
    </PlanFrame>
  )
}
