import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/qiz'
import type {
  AddressForm,
  ChainForm,
  Entry,
  EntryForm,
  FacilityForm,
  Home,
  PeriodForm,
  ProductForm,
  RuleForm,
} from '../lib/qiz'

export type Tab = 'PERIODS' | 'EXCEPTIONS' | 'FACTORIES' | 'PRODUCTS' | 'RULES'

/** Qualified zones: what is read, and every change that can be made */
export function useQiz(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const [at, setAt] = useState('')
  const [entries, setEntries] = useState<{ of: string; rows: Entry[] } | null>(null)
  const [entriesWhy, setEntriesWhy] = useState('')
  const facility = useWindow<FacilityForm>()
  const rule = useWindow<RuleForm>()
  const period = useWindow<PeriodForm>()
  const entry = useWindow<EntryForm>()
  const product = useWindow<ProductForm>()
  const address = useWindow<AddressForm>()
  const chain = useWindow<ChainForm>()
  const [tab, setTab] = useState<Tab>('PERIODS')
  const [asked, ask] = useState('')

  const load = useCallback(async () => {
    const { data: answer, error } = await data.qizHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(answer))
  }, [db])
  useEffect(() => void load(), [load])

  const loadEntries = useCallback(
    async (of: string) => {
      const { data: answer, error } = await data.qizEntries(db, of)
      setEntriesWhy(error ? errMsg(error) : '')
      if (!error) setEntries({ of, rows: rowsOf(answer) })
    },
    [db],
  )
  useEffect(() => {
    if (at) void loadEntries(at)
  }, [at, loadEntries])

  /** Runs one change and tells how it ended; true when it is stored */
  async function change(run: () => PromiseLike<{ error: unknown }>, done = 'Saved') {
    setBusy(true)
    const { error } = await run()
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return false
    }
    flash(done)
    void load()
    if (at) void loadEntries(at)
    return true
  }
  return {
    ...{ home, why, load, busy, facility, rule, period, entry, entriesWhy, loadEntries, ask },
    ...{ product, address, chain, tab, setTab },
    /** The export whose questions are open, as it is now */
    asked: entries?.rows.find(e => e.id === asked),
    /** the period that is shown, and its entries: never those of another one */
    at: home?.periods.find(p => p.id === at) ?? null,
    show: setAt,
    entries: entries && entries.of === at ? entries.rows : null,
    saveFacility: (p: FacilityForm) => facility.save(() => change(() => data.saveFacility(db, p))),
    saveRule: (p: RuleForm) => rule.save(() => change(() => data.saveRule(db, p))),
    savePeriod: (p: PeriodForm) => period.save(() => change(() => data.savePeriod(db, p))),
    saveProduct: (p: ProductForm) => product.save(() => change(() => data.saveProduct(db, p))),
    saveAddress: (p: AddressForm) => address.save(() => change(() => data.saveAddress(db, p))),
    saveInvoices: ({ entry_id, invoices }: ChainForm) =>
      chain.save(() => change(() => data.saveInvoices(db, { entry_id, invoices }))),
    saveEntry: (p: EntryForm) => entry.save(() => change(() => data.saveEntry(db, p))),
    saveCheck: (p: { entry_id: string; topic: string; answer: string; basis: string }) =>
      change(() => data.saveCheck(db, p)),
    removeEntry: (id: string) => entry.save(() => change(() => data.removeEntry(db, id), 'Removed')),
    closePeriod: (id: string, note: string) => change(() => data.closePeriod(db, id, note), 'Closed'),
    reopenPeriod: (id: string, reason: string) => change(() => data.reopenPeriod(db, id, reason), 'Opened again'),
  }
}
export type QizPage = ReturnType<typeof useQiz>
