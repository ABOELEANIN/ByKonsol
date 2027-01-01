'use client'
// ICON LIBRARY (Portal Super Admin, 23 Dec 2026): the icons in groups by the place that shows them, the icons the app still
// needs, and the upload of a dark and a light picture. Saved in public.app_icons; the needed icons are NEEDED_ICONS.
import { useMemo, useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { useVehicles } from '@/shared/ui/VehicleName'
import { useToast } from '@/shared/ui/kit'
import { useIconLibrary } from '../../hooks/useIconLibrary'
import { onlyFound } from '../../lib/groups'
import { vehicleTitle } from '../../lib/vehicleGroups'
import { findIcons, iconEntries, iconGroups, type IconEntry } from '../../lib/iconUses'
import { Groups } from '../library/Groups'
import { LibraryPage } from '../library/LibraryPage'
import { IconCard } from './IconCard'
import { IconUpload } from './IconUpload'

export default function IconLibrary() {
  const t = useT()
  const { flash, node: toast } = useToast()
  const lib = useIconLibrary(flash)
  const { own } = lib
  const { all: vehicles, failed } = useVehicles()
  const all = useMemo(() => iconEntries(vehicles), [vehicles])
  const groups = useMemo(() => iconGroups(all, name => !!own?.has(name), vehicles), [all, own, vehicles])
  const [typed, setTyped] = useState('')
  const [upload, setUpload] = useState<IconEntry | null>(null)
  const searching = !!typed.trim()
  const found = new Set(findIcons(all, typed, t))

  return (
    <>
      {toast}
      <LibraryPage
        title="APP ICON SETTINGS"
        sub="ICONS IN USE AND ICONS STILL NEEDED"
        hint="Search icons and places…"
        typed={typed}
        onType={setTyped}
        ready={!!own && (!!vehicles || failed)}
        failed={lib.failed}
        onRetry={lib.load}
      >
        <Groups
          groups={searching ? onlyFound(groups, i => found.has(i)) : groups}
          searching={searching}
          wanted="ICONS NEEDED"
          card={i => (
            <IconCard
              key={i.name}
              icon={i}
              own={own?.get(i.name)}
              busy={lib.busy}
              onUpload={() => setUpload(i)}
              onRemove={() => lib.remove(i.name)}
            />
          )}
        />
      </LibraryPage>
      {upload && (
        <IconUpload
          name={upload.name}
          note={own?.get(upload.name)?.note ?? (upload.vehicle ? vehicleTitle(upload.vehicle) : '')}
          busy={lib.busy}
          onClose={() => setUpload(null)}
          onSave={async icon => {
            if (await lib.save(icon)) setUpload(null)
          }}
        />
      )}
    </>
  )
}
