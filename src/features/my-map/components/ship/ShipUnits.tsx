// My MAP close-up: every vehicle, container and ULD of a shipment with its number and the weight of its cargo; a vehicle with its driver too.
import { useEffect, useRef, type ReactNode } from 'react'
import { isVehicle, kindOf } from '@/shared/lib/vehicles'
import { LoadSign } from '@/shared/ui/LoadSign'
import { EquipmentCode } from '@/shared/ui/VehicleName'
import { fmtNum, type Ship, type Truck } from '../../lib/mapLib'
import { containersOf, trucksOf } from '../../lib/vehiclesOf'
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

type Kind = 'TRUCK' | 'CONTAINER' | 'ULD'
const HEADS: Record<Kind, string> = { TRUCK: 'TRUCKS', CONTAINER: 'CONTAINERS', ULD: 'ULDs' }
const NUMBERS: Record<Kind, string> = { TRUCK: 'Truck number', CONTAINER: 'Container number', ULD: 'ULD number' }

function UnitBox({ t, kind, on }: { t: Truck; kind: Kind; on: boolean }) {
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
      <Fact name={NUMBERS[kind]}>{t.no}</Fact>
      <Fact name="Cargo weight">{t.kg == null ? null : `${fmtNum(t.kg)} kg`}</Fact>
      {kind === 'TRUCK' && (
        <>
          <Fact name="Driver name">{t.driver}</Fact>
          <Fact name="Mobile number">{t.phone && <a href={`tel:${t.phone.replace(/[^+\d]/g, '')}`}>{t.phone}</a>}</Fact>
        </>
      )}
    </div>
  )
}

/** By road the vehicles, else the containers or ULDs: what the picture shows and a click finds */
export const unitsShown = (s: Ship) => (s.mode === 'LAND' ? trucksOf(s) : containersOf(s))
const kindIn = (s: Ship, all: Truck[]): Kind =>
  s.mode === 'LAND' ? 'TRUCK' : s.mode === 'AIR' || all.some(t => kindOf(t.code) === 'ULD') ? 'ULD' : 'CONTAINER'

/** The vehicles, containers or ULDs of a shipment; the one that was clicked in the picture is marked */
export function ShipUnits({ s, chosen }: { s: Ship; chosen: number | null }) {
  const all = unitsShown(s)
  if (!all.length) return null
  const kind = kindIn(s, all)
  return (
    <div style={{ margin: '4px 0 12px' }}>
      <Caption>{HEADS[kind]}</Caption>
      {all.map((t, i) => (
        <UnitBox key={i} t={t} kind={kind} on={i === chosen} />
      ))}
    </div>
  )
}
