'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { vehicles } from '@/shared/data/reference'
import { recordOf } from '@/shared/lib/answers'
import {
  baseName,
  baseSaid,
  isVehicle,
  kindOf,
  sizeSaid,
  variantName,
  vehicleOf,
  type Variant,
  type Vehicles,
} from '@/shared/lib/vehicles'

// one question for every vehicle on every page; after a failure the next vehicle asks again
let asked: Promise<Vehicles | null> | null = null
function ask() {
  asked ??= (async () => {
    const { data, error } = await vehicles(createClient())
    const all = error ? null : recordOf<Vehicles>(data)
    if (!all) asked = null
    return all
  })()
  return asked
}

/** The vehicles of Master Data; null until they are there, and `failed` when they did not come */
export function useVehicles(on = true) {
  const [all, setAll] = useState<Vehicles | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let here = true
    if (on)
      void ask().then(list => {
        if (!here) return
        setAll(list)
        setFailed(!list)
      })
    return () => {
      here = false
    }
  }, [on])
  return { all, failed }
}

/** What a variant code means, such as "Dabbaba pickup · Single cab · 4×2"; nothing for another code */
export function VehicleName({ code }: { code: string }) {
  const { all } = useVehicles(isVehicle(code))
  const own = vehicleOf(all, code)
  if (!own) return null
  return [own.vehicle.name, ...variantName(own.variant)].map((name, i) => (
    <span key={name}>
      {i > 0 && ' · '}
      <span>{name}</span>
    </span>
  ))
}

/** The name of a vehicle by its base code, with the code before it: PUEGDB Dabbaba pickup */
export function BaseName({ base }: { base: string }) {
  const { all } = useVehicles()
  return (
    <span>
      <span translate="no">{base}</span> <span>{baseName(all, base)}</span>
    </span>
  )
}

/** A variant code with what it means behind it */
export const EquipmentCode = ({ code }: { code: string }) => (
  <span>
    <span translate="no">{code}</span> <VehicleName code={code} />
  </span>
)

const Missing = ({ children }: { children: string }) => <span style={{ color: '#D97706' }}>{children}</span>

/** The payload; it says so when nobody confirmed one */
function Payload({ of, kind }: { of: Variant; kind: ReturnType<typeof kindOf> }) {
  if (of.kg == null)
    return kind === 'VEHICLE' ? (
      <Missing>Payload is missing. Ask the supplier before loading.</Missing>
    ) : (
      <Missing>Payload is missing. Ask the carrier before loading.</Missing>
    )
  return (
    <>
      <span>{kind === 'VEHICLE' ? 'Estimated payload' : 'Payload'}</span>{' '}
      <span translate="no">{of.kg.toLocaleString('en-US')} kg</span>
    </>
  )
}

/** How large the cargo space is, or the base when only that is known */
function Space({ of }: { of: Variant }) {
  const [size, base] = [sizeSaid(of), baseSaid(of)]
  if (!size && !base) return <span>No size of the cargo space</span>
  return (
    <>
      <span>{size ? 'Cargo space' : 'Size of the base'}</span> <span translate="no">{size ?? base}</span>
    </>
  )
}

/** How much a variant carries and how large its cargo space is; it says so when a figure is missing */
export function Carries({ of, code }: { of: Variant; code: string }) {
  return (
    <>
      <Payload of={of} kind={kindOf(code)} />
      {of.m3 != null && (
        <>
          {' · '}
          <span>Volume</span> <span translate="no">{of.m3} m³</span>
        </>
      )}
      {' · '}
      <Space of={of} />
    </>
  )
}
/** The same for a code */
export function VehicleCarries({ code }: { code: string }) {
  const { all } = useVehicles(isVehicle(code))
  const own = vehicleOf(all, code)
  return own && <Carries of={own.variant} code={code} />
}
