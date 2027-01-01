import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { usePapers } from '@/features/customs/papers'
import { siteOptions, type Opt } from '@/features/industrial/parts'
import { createClient } from '@/infra/supabase/client'
import type { Json } from '@/infra/supabase/database.types'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/ida'
import { proposed, type ContentForm, type NeedForm } from '../lib/forms'
import type { Content, Happening, Import, Licence, Need, NeedLine, Product, ProductionLine } from '../lib/ida'

export type Tab = 'LICENCES' | 'PRODUCTS' | 'CAPACITY' | 'NEEDS' | 'APPROVALS' | 'CONTENT'
type Home = {
  organization: string
  on: boolean
  licences: Licence[]
  events: Happening[]
  products: Product[]
  lines: ProductionLine[]
  needs: Need[]
  contents: Content[]
  sites: { code: string; name: string | null }[]
  imports: Import[]
  /** Whether the organization has Customs: without it an import counts from its GRN */
  customs: boolean
}
type ProductForm = { head: Values; goods: Values[] }

function useWindows() {
  return {
    licence: useWindow<Values>(),
    event: useWindow<Values>(),
    product: useWindow<ProductForm>(),
    line: useWindow<Values>(),
    capacity: useWindow<Values>(),
    need: useWindow<NeedForm>(),
    take: useWindow<{ line: NeedLine; need: Need; values: Values }>(),
    content: useWindow<ContentForm>(),
  }
}

/** The page INDUSTRIAL DEVELOPMENT AUTHORITY: what is read, and every change that can be made */
export function useIda(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<Tab>('LICENCES')
  const [busy, setBusy] = useState(false)
  const [shown, show] = useState('')
  const w = useWindows()

  const load = useCallback(async () => {
    const { data: answer, error } = await data.idaHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(answer))
  }, [db])
  useEffect(() => void load(), [load])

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
    await load()
    return true
  }
  const papers = usePapers({ db, organization: home?.organization ?? '', busy, flash, change })
  const sites: Opt[] = siteOptions(home?.sites ?? [])
  return {
    ...{ db, home, why, load, tab, setTab, busy, flash, papers, sites, shown, show, ...w },
    /** The record whose window is open, as it is now */
    shownLicence: home?.licences.find(x => x.id === shown),
    shownNeed: home?.needs.find(x => x.id === shown),
    shownContent: home?.contents.find(x => x.id === shown),
    saveLicence: (p: Values) => w.licence.save(() => change(() => data.saveLicence(db, p))),
    licenceStep: (p: Json) => change(() => data.licenceStep(db, p)),
    saveEvent: (p: Values) => w.event.save(() => change(() => data.saveEvent(db, p))),
    closeEvent: (id: number) => change(() => data.saveEvent(db, { id })),
    saveProduct: (f: ProductForm) =>
      w.product.save(() => change(() => data.saveProduct(db, { ...f.head, goods: f.goods }))),
    saveLine: (p: Values) => w.line.save(() => change(() => data.saveLine(db, p))),
    saveCapacity: (p: Values) => w.capacity.save(() => change(() => data.saveCapacity(db, p))),
    saveNeed: (f: NeedForm) =>
      w.need.save(() =>
        change(() =>
          data.saveNeed(db, {
            ...{ ...f.head, layer: f.layer, plan: f.plan },
            lines: f.lines.map(l => ({ ...l, parts: f.parts[l.item_code] ?? [] })),
          }),
        ),
      ),
    needStep: (p: Json) => change(() => data.needStep(db, p)),
    saveTake: (line_id: number, p: Values) => w.take.save(() => change(() => data.saveTake(db, { ...p, line_id }))),
    takeStep: (p: Json) => change(() => data.takeStep(db, p)),
    saveContent: (f: ContentForm) =>
      w.content.save(() => change(() => data.saveContent(db, { ...f.head, layer: f.layer, lines: f.lines }))),
    contentStep: (p: Json) => change(() => data.contentStep(db, p)),
    proposeContent: async (item: string) => {
      setBusy(true)
      const { data: found, error } = await data.proposeContent(db, item)
      setBusy(false)
      if (error) flash(errMsg(error), false)
      else w.content.change(f => proposed(f, found as Parameters<typeof proposed>[1]))
    },
  }
}
export type Ida = ReturnType<typeof useIda>
export type Loaded = Ida & { home: Home }
