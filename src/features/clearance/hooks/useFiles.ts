import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { NO_CHOICE } from '../lib/choice'
import { usePapers } from '@/features/customs/papers'
import { createClient } from '@/infra/supabase/client'
import type { Json } from '@/infra/supabase/database.types'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/files'
import { movementOf, sentMovement, type CustomsFile, type Home, type RuleRow } from '../lib/files'
import { permitToSave, type ApprovalForm } from '../lib/permit'
import { useGoods } from './useGoods'

export type Tab = 'FILES' | 'STOCK' | 'RULES' | 'REGISTER' | 'PROFILE'
export type Part =
  | 'WHOLE'
  | 'SHIPMENT'
  | 'ROUTE'
  | 'PERMIT'
  | 'CHECKLIST'
  | 'CHECKED'
  | 'GOODS'
  | 'CUSTOMS'
  | 'MODULES'
  | 'PAPERS'
  | 'HISTORY'

/** The page CUSTOMS FILES: the list, one open file, and every change that can be made */
export function useFiles(flash: (msg: string, ok?: boolean) => void, way = '') {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [file, setFile] = useState<CustomsFile | null>(null)
  const [rules, setRules] = useState<RuleRow[] | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<Tab>('FILES')
  const [part, setPart] = useState<Part>('ROUTE')
  const [busy, setBusy] = useState(false)
  const [only, setOnly] = useState({ ...NO_CHOICE, way })
  const [movement, setMovement] = useState<Values>({})
  const [item, fact] = [useWindow<Values>(), useWindow<Values>()]

  const load = useCallback(async () => {
    const { data: got, error } = await data.filesHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(got))
  }, [db])
  const read = useCallback(
    async (id: string) => {
      const { data: got, error } = await data.fileOf(db, id)
      const next = recordOf<CustomsFile>(got)
      if (error || !next) return flash(errMsg(error), false)
      setFile(next)
      setMovement(movementOf(next))
    },
    [db, flash],
  )
  useEffect(() => void load(), [load])
  // another page can link to one file, or to the customs profile
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search)
    const named = asked.get('file')
    if (named) void read(named)
    if (asked.get('tab') === 'PROFILE') setTab('PROFILE')
  }, [read])

  async function showRules() {
    setTab('RULES')
    if (rules) return
    const { data: got, error } = await data.fileRules(db)
    if (error) return flash(errMsg(error), false)
    setRules(recordOf<{ routes: RuleRow[] }>(got)?.routes ?? [])
  }
  /** Runs one change and tells how it ended; true when it is stored */
  async function run(call: () => PromiseLike<{ error: unknown }>, done = 'Saved') {
    setBusy(true)
    const { error } = await call()
    setBusy(false)
    flash(error ? errMsg(error) : done, !error)
    if (!error) await Promise.all([load(), file ? read(file.file.id) : undefined])
    return !error
  }
  const papers = usePapers({ db, organization: home?.organization ?? '', busy, flash, change: run })
  const work = useGoods({ db, file, shown: part === 'GOODS', flash, run })
  const id = file?.file.id ?? ''
  async function open(of: string, at: Part = 'ROUTE') {
    setPart(at)
    await read(of)
  }
  return {
    ...work,
    ...{
      flash,
      home,
      file,
      rules,
      why,
      load,
      tab,
      part,
      setPart,
      busy,
      movement,
      papers,
      item,
      fact,
      showRules,
      only,
      setOnly,
    },
    showFiles: () => setTab('FILES'),
    showRegister: () => setTab('REGISTER'),
    showProfile: () => setTab('PROFILE'),
    showControl: () => {
      setTab('STOCK')
      void work.showStock()
    },
    open,
    /** Opens the file for the next step of released goods */
    nextFile: async () => {
      const got: { id?: string | null } = {}
      const done = await run(async () => {
        const { data: made, error } = await data.nextFile(db, id)
        got.id = made
        return { error }
      })
      if (done && got.id) await open(got.id)
    },
    close: () => {
      setFile(null)
      if (tab === 'STOCK') void work.showStock()
    },
    typeMovement: (more: Values) => setMovement(was => ({ ...was, ...more })),
    approveTransfer: (p: ApprovalForm & { zone: string; what: string }) =>
      run(() => data.approveTransfer(db, { ...p, id })),
    savePermit: (v: Values) => run(() => data.savePermit(db, permitToSave(id, v))),
    saveWhole: (p: { [key: string]: Json }) => run(() => data.saveWhole(db, { ...p, id })),
    saveCheck: (p: Json) => run(() => data.saveCheck(db, p)),
    saveMovement: () => run(() => data.saveMovement(db, sentMovement(movement))),
    choose: (route: string, purpose: string) => run(() => data.chooseRoute(db, { id, route, purpose })),
    saveItem: (p: Values) => item.save(() => run(() => data.saveItem(db, p))),
    saveFact: (p: Values) => fact.save(() => run(() => data.saveFact(db, { ...p, id }))),
    step: (action: string, note = '', more: { [key: string]: Json } = {}) =>
      run(() => data.fileStep(db, { id, action, note, ...more })),
  }
}
export type Files = ReturnType<typeof useFiles>
export type Loaded = Files & { home: Home }
export type Opened = Loaded & { file: CustomsFile }
