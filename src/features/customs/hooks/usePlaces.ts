'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { cstPlaceSave, cstPlacesHome } from '../data/customs'
import type { OwnPlace, PlacesHome } from '../lib/places'

/** The tab PLACES of the customs page */
export function usePlaces(flash: (text: string, ok?: boolean) => void) {
  const supabase = useMemo(() => createClient(), [])
  const [home, setHome] = useState<PlacesHome | null>(null)
  const [why, setWhy] = useState('')
  const [form, setForm] = useState<OwnPlace | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await cstPlacesHome(supabase)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<PlacesHome>(data))
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  async function save(p: OwnPlace) {
    setBusy(true)
    const { error } = await cstPlaceSave(supabase, { p })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Saved')
    setForm(null)
    load()
  }
  return { home, why, load, form, setForm, busy, save }
}
export type PlacesPage = ReturnType<typeof usePlaces>
