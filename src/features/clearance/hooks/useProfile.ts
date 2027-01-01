import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { useLocale } from '@/infra/i18n/client'
import { createClient } from '@/infra/supabase/client'
import type { Json } from '@/infra/supabase/database.types'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import { profileOf, saveProfile } from '../data/files'
import type { Profile } from '../lib/profile'

/** The tab CUSTOMS PROFILE */
export function useProfile(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const locale = useLocale()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const form = useWindow<Values>()
  const load = useCallback(async () => {
    const { data, error } = await profileOf(db, locale)
    setWhy(error ? errMsg(error) : '')
    if (!error) setProfile(recordOf<Profile>(data))
  }, [db, locale])
  useEffect(() => void load(), [load])

  async function send(p: { [key: string]: Json }) {
    setBusy(true)
    const { error } = await saveProfile(db, p)
    setBusy(false)
    flash(error ? errMsg(error) : 'Saved', !error)
    if (!error) void load()
    return !error
  }
  return {
    ...{ profile, why, load, busy, form },
    save: (v: Values) => form.save(() => send({ ...v, action: 'SAVE' })),
    end: (id: string, note: string) => send({ id, note, action: 'END' }),
  }
}
export type ProfilePage = ReturnType<typeof useProfile>
