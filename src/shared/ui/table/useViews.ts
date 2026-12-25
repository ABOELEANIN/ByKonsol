import { useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { myViews, saveViews } from '@/shared/data/layouts'
import { viewsIn, withView, type View } from '@/shared/lib/listRows'
import { errMsg } from '../kit'

/** The views a person saved for one list. They are read when somebody asks for them. */
export function useViews(list: string) {
  const db = useMemo(() => createClient(), [])
  const [views, setViews] = useState<View[] | null>(null)
  const [why, setWhy] = useState('')

  async function read() {
    const { data, error } = await myViews(db, list)
    if (error) return setWhy(errMsg(error))
    setWhy('')
    setViews(viewsIn(data?.pref))
  }
  async function write(next: View[]) {
    const {
      data: { user },
    } = await db.auth.getUser()
    if (!user) return setWhy('Please sign in again')
    const { error } = await saveViews(db, user.id, list, next)
    if (error) return setWhy(errMsg(error))
    setWhy('')
    setViews(next)
  }
  return {
    ...{ views, why, read },
    add: (v: View) => write(withView(views ?? [], v)),
    drop: (name: string) => write((views ?? []).filter(v => v.name !== name)),
  }
}
