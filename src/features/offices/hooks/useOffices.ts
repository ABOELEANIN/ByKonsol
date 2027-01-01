import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { createClient } from '@/infra/supabase/client'
import type { Json } from '@/infra/supabase/database.types'
import { recordOf } from '@/shared/lib/answers'
import { fileRows } from '@/shared/lib/sheet'
import { readForm, type SheetRow } from '@/shared/lib/sheetForm'
import { useLatest } from '@/shared/lib/useLatest'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/offices'
import { asRow, COLS, type Home } from '../lib/offices'

export type Tab = 'LISTS' | 'GAPS' | 'PORTS'
export type Picked = { name: string; missing: string[]; rows: SheetRow[]; failed: boolean }

/** The page CUSTOMS OFFICES: a country, its lists, the rows of the opened one, and the window that brings a list in */
export function useOffices(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [country, setCountry] = useState('EG')
  const [open, setOpen] = useState('')
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<Tab>('LISTS')
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<Picked | null>(null)
  const form = useWindow<Values>()
  const latest = useLatest()

  const load = useCallback(async () => {
    const mine = latest()
    const { data: got, error } = await data.officeLists(db, country, open)
    if (!mine()) return
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(got))
  }, [db, country, open, latest])
  useEffect(() => void load(), [load])

  async function run(call: () => PromiseLike<{ error: unknown }>, done = 'Saved') {
    setBusy(true)
    const { error } = await call()
    setBusy(false)
    flash(error ? errMsg(error) : done, !error)
    if (!error) await load()
    return !error
  }
  return {
    ...{ country, open, home, why, load, tab, setTab, busy, picked, form, setOpen },
    choose: (code: string) => {
      setOpen('')
      setCountry(code)
    },
    begin: () => {
      setPicked(null)
      form.open({})
    },
    read: async (file: File) => {
      try {
        setPicked({ name: file.name, failed: false, ...readForm(await fileRows(file), COLS) })
      } catch {
        setPicked({ name: file.name, failed: true, missing: [], rows: [] })
      }
    },
    save: (v: Values) =>
      form.save(() =>
        run(() => {
          const rows = (picked?.rows ?? []).map(r => asRow(r.values))
          return data.saveList(db, { ...v, country, file_name: picked?.name ?? '', rows } as Json)
        }, 'It waits for the approval of a portal admin'),
      ),
    step: (id: string, action: string, note = '') => run(() => data.listStep(db, { id, action, note })),
  }
}
export type Offices = ReturnType<typeof useOffices>
