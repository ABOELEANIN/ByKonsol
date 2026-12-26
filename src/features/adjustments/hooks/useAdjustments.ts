import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { usePapers } from '@/features/customs/papers'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { fileRows } from '@/shared/lib/sheet'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/adjustments'
import type { Home } from '../lib/adjustments'
import { entriesOf } from '../lib/books'
import { toSave } from '../lib/forms'

export type Tab = 'LIST' | 'WAITING' | 'BOOKS' | 'RATES' | 'SUMS'

/** The page LANDED COST ADJUSTMENTS: what is read, and every change that can be made */
export function useAdjustments(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<Tab>('LIST')
  const [busy, setBusy] = useState(false)
  const [shown, show] = useState('')
  const [form, step, rate] = [useWindow<Values>(), useWindow<Values>(), useWindow<Values>()]

  const load = useCallback(async () => {
    const { data: got, error } = await data.adjustmentsHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(got))
  }, [db])
  useEffect(() => void load(), [load])

  /** Runs one change and tells how it ended; true when it is stored */
  async function run(call: () => PromiseLike<{ error: unknown }>, done = 'Saved') {
    setBusy(true)
    const { error } = await call()
    setBusy(false)
    flash(error ? errMsg(error) : done, !error)
    if (!error) await load()
    return !error
  }
  const papers = usePapers({ db, organization: home?.organization ?? '', busy, flash, change: run })
  async function readBooks(file: File) {
    const rows = await fileRows(file).catch(() => null)
    if (!rows) return flash('This file cannot be read', false)
    const got = entriesOf(rows)
    if (got.missing) return flash('The file needs the headings ENTRY, DAY, ACCOUNT, DEBIT, CREDIT and CURRENCY', false)
    await run(() => data.importBooks(db, { file_name: file.name, rows: got.rows }), 'The entries were read in')
  }
  const lineOf = (v: Values) => home?.lines.find(l => l.line_id === v.line_id)
  return {
    ...{ home, why, load, tab, setTab, busy, papers, show, form, step, rate, flash, readBooks },
    /** The adjustment whose window is open, as it is now */
    shown: home?.adjustments.find(a => a.id === shown),
    save: (v: Values) => form.save(() => run(() => data.saveAdjustment(db, toSave(v, lineOf(v))))),
    press: (id: string, action: string, note = '') => run(() => data.adjustmentStep(db, { id, action, note })),
    saveStep: (v: Values) => step.save(() => run(() => data.adjustmentStep(db, v))),
    retry: (settlement: string) => run(() => data.retryAdjustment(db, settlement), 'Tried again'),
    saveRate: (v: Values) => rate.save(() => run(() => data.saveRate(db, v))),
    rateStep: (id: number, action: string, note = '') => run(() => data.rateStep(db, id, action, note)),
    reverse: (id: string, note: string) => run(() => data.reverseAdjustment(db, id, note)),
  }
}
export type Loaded = ReturnType<typeof useAdjustments> & { home: Home }
