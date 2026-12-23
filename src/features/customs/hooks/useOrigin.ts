import { useCallback, useEffect, useRef, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { cmpOriginCheck, cmpOriginItemCheck, cmpOriginMeta } from '../data/customs'
import { type Row, pickMap, today } from '../lib/custody'

/** A form with the answer to it: a change takes the answer away, also one that is still on its way. */
function useAsked<T>(first: T) {
  const [form, setForm] = useState(first)
  const [res, setRes] = useState<Row | null>(null)
  const nth = useRef(0)
  const change = (part: Partial<T>) => {
    nth.current++
    setForm(f => ({ ...f, ...part }))
    setRes(null)
  }
  return { form, res, setRes, change, nth }
}

export function useOrigin(supabase: Db, flash: (text: string, ok?: boolean) => void) {
  const [busy, setBusy] = useState(false)
  const [meta, setMeta] = useState<Row | null>(null)
  const [failed, setFailed] = useState('')
  const [reference, setReference] = useState('')
  const item = useAsked({ item_code: '', qty: '1', scheme_code: '', ex_works: '', as_of: today(), pick: '' })
  const exported = useAsked({ consumption_id: '', scheme_code: '', ex_works: '' })

  const load = useCallback(async () => {
    setFailed('')
    const { data, error } = await cmpOriginMeta(supabase, { p_tenant: null })
    if (error) setFailed(errMsg(error))
    else setMeta(recordOf<Row>(data))
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  /** Asks, tells a refusal, and shows the answer if the form is still the same */
  async function ask(
    of: { nth: { current: number }; setRes: (r: Row | null) => void },
    run: () => PromiseLike<{ data: unknown; error: unknown }>,
  ) {
    const mine = of.nth.current
    setBusy(true)
    const { data, error } = await run()
    setBusy(false)
    if (error) flash(errMsg(error), false)
    else if (mine === of.nth.current) of.setRes(recordOf<Row>(data))
    return !error
  }

  async function checkItem() {
    const f = item.form
    if (!f.item_code || !(Number(f.qty) > 0)) {
      flash('Pick the exported goods and a quantity', false)
      return
    }
    await ask(item, () =>
      cmpOriginItemCheck(supabase, {
        p_tenant: null,
        p_item: f.item_code,
        p_qty: Number(f.qty),
        p_scheme: f.scheme_code || null,
        p_ex_works: f.ex_works === '' ? null : Number(f.ex_works),
        p_as_of: f.as_of || today(),
        p_choices: {},
        p_lot_first: pickMap(f.pick),
      }),
    )
  }

  async function checkExport(save: boolean) {
    const f = exported.form
    if (!f.consumption_id || !f.scheme_code) {
      flash('Pick an export and an agreement', false)
      return
    }
    const done = await ask(exported, () =>
      cmpOriginCheck(supabase, {
        p_tenant: null,
        p_consumption_id: Number(f.consumption_id),
        p_scheme: f.scheme_code,
        p_ex_works: f.ex_works === '' ? null : Number(f.ex_works),
        p_save: save,
        p_reference: reference || null,
      }),
    )
    if (done && save) {
      flash('Saved')
      load()
    }
  }

  const agreements = (meta?.schemes || []).map(s => ({
    value: s.scheme_code ?? '',
    label: `${s.scheme_code} · ${s.name_en || ''}`,
  }))
  return {
    busy,
    meta,
    failed,
    load,
    agreements,
    item: { ...item, check: checkItem },
    exported: { ...exported, reference, setReference, check: checkExport },
  }
}
