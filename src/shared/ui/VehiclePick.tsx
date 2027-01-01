'use client'
import dynamic from 'next/dynamic'
import { useState } from 'react'
import { Btn } from './kit'

// the list and its search load when somebody opens them
const VehiclePicker = dynamic(() => import('./VehiclePicker'), { ssr: false })

/** The button that opens the vehicles of Master Data, those of one mode of transport or all, and answers with a variant code */
export function VehiclePick({ pick, mode }: { pick: (code: string) => void; mode?: string }) {
  const [open, setOpen] = useState(false)
  if (open) return <VehiclePicker pick={pick} mode={mode} close={() => setOpen(false)} />
  return (
    <div style={{ marginTop: 10 }}>
      <Btn small variant="ghost" onClick={() => setOpen(true)}>
        + CHOOSE A VEHICLE
      </Btn>
    </div>
  )
}
