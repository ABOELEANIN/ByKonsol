'use client'
import { createClient } from '@/infra/supabase/client'
import { itemDisplayName } from '@/shared/lib/itemName'
import { saveServices } from '../../data/shipments'
import {
  arranger,
  byMove,
  offered,
  serviceForm,
  servicesSaved,
  type Service,
  type ServiceForm,
  type ShipmentServices,
} from '../../lib/services'
import { EditCard } from './EditCard'
import { font } from './look'
import { Terms } from './Terms'

const nameOf = (s: Service) => itemDisplayName({ description: s.name, names: s.names })

function Name({ service, inbound }: { service: Service; inbound: boolean }) {
  return (
    <span style={{ minWidth: 0 }}>
      <span translate="no" style={{ fontWeight: service.who === 'OWN' ? 700 : 400 }}>
        {nameOf(service)}
      </span>
      <span style={{ display: 'block', fontSize: 12, color: 'var(--byk-dim)' }}>{arranger(service.who, inbound)}</span>
    </span>
  )
}

/** The services under the move they belong to, one column for each move */
function Moves({ services, row }: { services: Service[]; row: (s: Service) => React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '18px 24px' }}>
      {byMove(services).map(m => (
        <div key={m.move} role="group" aria-label={m.label} style={{ minWidth: 0 }}>
          <div
            style={{
              ...{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' },
              ...{ borderBottom: '1px solid var(--byk-border)', paddingBottom: 6, marginBottom: 8 },
            }}
          >
            {m.label}
          </div>
          {m.services.map(row)}
        </div>
      ))}
    </div>
  )
}
const line: React.CSSProperties = {
  ...{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '6px 0' },
  ...{ fontFamily: font, fontSize: 14, color: 'var(--byk-text)' },
}
const said = (text: string) => (
  <div role="status" style={{ fontFamily: font, fontSize: 13, color: 'var(--byk-dim)' }}>
    {text}
  </div>
)

function Chosen({ s }: { s: ShipmentServices }) {
  if (!s.planned) return said('Plan the route first: the services follow the mode of transport')
  if (!s.at) return said('No services are chosen yet.')
  if (!s.chosen.length) return said('This shipment needs no service.')
  return (
    <Moves
      services={s.chosen}
      row={x => (
        <div key={x.key} style={line}>
          <Name service={x} inbound={s.inbound} />
        </div>
      )}
    />
  )
}

/** THE SERVICE, the second part of THE PLAN: the Logistics team chooses the services that each move needs. */
export default function ServiceCard({ shipmentId, services }: { shipmentId: string; services: ShipmentServices }) {
  return (
    <EditCard<ShipmentServices, ServiceForm>
      id="shipment-services"
      title="THE SERVICE"
      icon="the-service"
      note="Step 2, done by the Logistics team: choose the services that each move needs. What your organization arranges by the Incoterm is ticked at first."
      first={services}
      may={services.may && services.planned}
      open={s => (s.at ? 'CHANGE THE SERVICES' : 'CHOOSE THE SERVICES')}
      formOf={serviceForm}
      view={s => (
        <>
          <Terms of={s} />
          <Chosen s={s} />
        </>
      )}
      boxes={(form, set) => (
        <>
          <Terms of={services} />
          <Moves
            services={offered(services)}
            row={x => (
              <label key={x.key} style={{ ...line, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={!!form[x.key]}
                  onChange={e => set(x.key, e.target.checked ? 'Y' : '')}
                  style={{ marginTop: 3 }}
                />
                <Name service={x} inbound={services.inbound} />
              </label>
            )}
          />
        </>
      )}
      save={f => saveServices(createClient(), { p_shipment: shipmentId, p_keys: servicesSaved(f) })}
    />
  )
}
