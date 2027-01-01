'use client'
// APP GRAPHICS SETTINGS (Portal Super Admin, 1 Jan 2027): the pictures of the app that are not icons, in groups: the signs and
// vehicles of My MAP, which can be replaced here, and the 3D models, logos and flags (docs/adr/0119).
import { useState } from 'react'
import { useLocale, useT } from '@/infra/i18n/client'
import { useVehicles } from '@/shared/ui/VehicleName'
import { useToast } from '@/shared/ui/kit'
import { useIconLibrary } from '../../hooks/useIconLibrary'
import { countryName } from '../../lib/countryName'
import { graphicGroups, type Graphic } from '../../lib/graphics'
import { holds, onlyFound } from '../../lib/groups'
import { vehicleTitle } from '../../lib/vehicleGroups'
import { IconUpload } from '../icons/IconUpload'
import { Groups } from '../library/Groups'
import { LibraryPage } from '../library/LibraryPage'
import { GraphicCard } from './GraphicCard'

export default function GraphicsLibrary() {
  const t = useT()
  const locale = useLocale()
  const { flash, node: toast } = useToast()
  const lib = useIconLibrary(flash)
  const [typed, setTyped] = useState('')
  const [upload, setUpload] = useState<Graphic | null>(null)
  const { own } = lib
  const { all: vehicles, failed } = useVehicles()
  const groups = graphicGroups(name => !!own?.has(name), vehicles)
  const searching = !!typed.trim()
  const isFound = (g: Graphic) =>
    holds(
      [
        g.name,
        g.label && t(g.label),
        g.vehicle && `${vehicleTitle(g.vehicle, t)} ${g.vehicle.find}`,
        g.country && countryName(g.country, locale),
      ].join(' '),
      typed,
    )

  return (
    <>
      {toast}
      <LibraryPage
        title="APP GRAPHICS SETTINGS"
        sub="SIGNS, 3D MODELS, LOGOS AND FLAGS"
        hint="Search graphics…"
        typed={typed}
        onType={setTyped}
        ready={!!own && (!!vehicles || failed)}
        failed={lib.failed}
        onRetry={lib.load}
      >
        <Groups
          groups={searching ? onlyFound(groups, isFound) : groups}
          searching={searching}
          wanted="GRAPHICS NEEDED"
          card={g => (
            <GraphicCard
              key={g.name}
              graphic={g}
              own={g.own ? own?.get(g.own) : undefined}
              busy={lib.busy}
              onUpload={() => setUpload(g)}
              onRemove={() => lib.remove(g.own!)}
            />
          )}
        />
      </LibraryPage>
      {upload && (
        <IconUpload
          name={upload.own!}
          graphic
          note={own?.get(upload.own!)?.note ?? (upload.vehicle ? vehicleTitle(upload.vehicle) : '')}
          busy={lib.busy}
          onClose={() => setUpload(null)}
          onSave={async picture => {
            if (await lib.save(picture)) setUpload(null)
          }}
        />
      )}
    </>
  )
}
