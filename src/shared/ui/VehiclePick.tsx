'use client'
import dynamic from 'next/dynamic'
import { useState } from 'react'
import { kindFor } from '@/shared/lib/vehicles'
import { Btn } from './kit'

// the list and its search load when somebody opens them
const VehiclePicker = dynamic(() => import('./VehiclePicker'), { ssr: false })

const OPEN = { VEHICLE: '+ CHOOSE A VEHICLE', CONTAINER: '+ CHOOSE A CONTAINER', ULD: '+ CHOOSE A ULD' }

/** The button that opens the vehicles, containers or unit load devices of a mode of transport, without a mode every vehicle, and
 *  answers with a variant code */
export function VehiclePick({ pick, mode }: { pick: (code: string) => void; mode?: string }) {
  const [open, setOpen] = useState(false)
  if (open) return <VehiclePicker pick={pick} mode={mode} close={() => setOpen(false)} />
  return (
    <div style={{ marginTop: 10 }}>
      <Btn small variant="ghost" onClick={() => setOpen(true)}>
        {OPEN[kindFor(mode) ?? 'VEHICLE']}
      </Btn>
    </div>
  )
}
