// My MAP close-up: every vehicle of a shipment with its number, the weight of its cargo, its driver and the mobile number.
import { useEffect, useRef, type ReactNode } from 'react'
import { isVehicle } from '@/shared/lib/vehicles'
import { LoadSign } from '@/shared/ui/LoadSign'
import { EquipmentCode } from '@/shared/ui/VehicleName'
import { fmtNum, type Ship, type Truck } from '../../lib/mapLib'
import { trucksOf } from '../../lib/vehiclesOf'
import { Caption } from './parts'

/** One fact; it says so when nobody entered it */
const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div style={{ display: 'flex', gap: 8, fontSize: 12, padding: '1px 0' }}>
    <span style={{ width: 96, flexShrink: 0, color: 'var(--byk-sub)' }}>{name}</span>
    {children ? (
      <bdi translate="no" style={{ color: 'var(--byk-text)', wordBreak: 'break-word', minWidth: 0 }}>
        {children}
      </bdi>
    ) : (
      <span style={{ color: '#D97706' }}>Not entered</span>
    )}
  </div>
)

function TruckBox({ t, on }: { t: Truck; on: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (on) box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [on])
  return (
    <div
      ref={box}
      aria-current={on || undefined}
      style={{
        border: `1px solid ${on ? '#0EA5E9' : 'var(--byk-border)'}`,
        background: on ? '#0EA5E91F' : undefined,
        borderRadius: 7,
        padding: '6px 8px',
        marginTop: 6,
      }}
    >
      {isVehicle(t.code) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--byk-text)' }}>
          <LoadSign load={t.code} />
          <EquipmentCode code={t.code} />
        </div>
      )}
      <Fact name="Truck number">{t.no}</Fact>
      <Fact name="Cargo weight">{t.kg == null ? null : `${fmtNum(t.kg)} kg`}</Fact>
      <Fact name="Driver name">{t.driver}</Fact>
      <Fact name="Mobile number">{t.phone && <a href={`tel:${t.phone.replace(/[^+\d]/g, '')}`}>{t.phone}</a>}</Fact>
    </div>
  )
}

/** The vehicles of a shipment; the one that was clicked in the picture is marked */
export function ShipTrucks({ s, chosen }: { s: Ship; chosen: number | null }) {
  const all = trucksOf(s)
  if (!all.length) return null
  return (
    <div style={{ margin: '4px 0 12px' }}>
      <Caption>TRUCKS</Caption>
      {all.map((t, i) => (
        <TruckBox key={i} t={t} on={i === chosen} />
      ))}
    </div>
  )
}
