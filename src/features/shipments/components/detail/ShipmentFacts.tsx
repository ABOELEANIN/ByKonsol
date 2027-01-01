import type { ReactNode } from 'react'
import { incotermLabel } from '@/shared/lib/incoterms'
import { CollapseCard } from '@/shared/ui/Collapse'
import { When } from '@/shared/ui/TimeZone'
import type { shipmentDetail } from '../../data/pages'
import CapacityLine from './CapacityLater'
import ScenarioLine from './ScenarioLater'
import { colorOf, font } from './look'

type Detail = Awaited<ReturnType<typeof shipmentDetail>>['data']
type Props = {
  id: string
  shipment: {
    module_code: string | null
    counterparty_name: string | null
    due_at: string | null
    created_at: string | null
  }
  detail: Detail
}

const day = (at: string | null) => at && <When at={at} day />

function Line({ label, value }: { label: string; value: ReactNode }) {
  if (!value) return null
  return (
    <div style={{ display: 'flex', gap: 16, padding: '6px 0', borderBottom: '1px solid var(--byk-border)' }}>
      <span
        style={{
          fontFamily: font,
          fontSize: 12,
          color: 'var(--byk-dim)',
          letterSpacing: '0.03em',
          width: 140,
          flexShrink: 0,
        }}
      >
        {label}
      </span>
      <span style={{ fontFamily: font, fontSize: 14, color: 'var(--byk-text)' }}>{value}</span>
    </div>
  )
}

/** Ports, terms and dates of a shipment. */
export function ShipmentFacts({ id, shipment, detail }: Props) {
  const color = colorOf(shipment.module_code)
  const abroad = shipment.module_code === 'FIN' || shipment.module_code === 'FOU'
  return (
    <CollapseCard
      id="shipment-details"
      style={{ borderInlineStart: `3px solid ${color}`, padding: '20px 24px', marginBottom: 20 }}
      headerStyle={{ marginBottom: 14 }}
      header={
        <div
          style={{
            fontFamily: font,
            fontWeight: 700,
            fontSize: 13,
            color: 'var(--byk-text)',
            letterSpacing: '0.03em',
          }}
        >
          SHIPMENT DETAILS
        </div>
      }
    >
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 32px' }}>
        <div>
          <Line label="PORT OF LOADING" value={detail?.port_of_loading} />
          <Line label="PORT OF DISCHARGE" value={detail?.port_of_discharge} />
          <Line label="INCOTERM" value={incotermLabel(detail?.incoterm)} />
          <Line label="TRADE CAPACITY" value={abroad && <CapacityLine shipmentId={id} />} />
          <Line label="EXPORT SCENARIO" value={shipment.module_code === 'FOU' && <ScenarioLine shipmentId={id} />} />
        </div>
        <div>
          <Line label="COUNTERPARTY" value={shipment.counterparty_name} />
          <Line label="DUE DATE" value={day(shipment.due_at)} />
          <Line label="CREATED" value={day(shipment.created_at)} />
        </div>
      </div>
    </CollapseCard>
  )
}
