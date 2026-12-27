import { useEffect, useRef, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { exportConsumptionBuild, exportProofs } from '../data/customs'
import { type ExForm, type ExportProof, type Row, choiceMap, pickMap, today } from '../lib/custody'

type Props = {
  supabase: Db
  flash: (text: string, ok?: boolean) => void
  setBusy: (on: boolean) => void
  /** custody was written off */
  saved: () => void
}

/** The export consumption form. Only what the preview shows can be saved, and once. */
export function useExport({ supabase, flash, setBusy, saved }: Props) {
  const [ex, setEx] = useState<ExForm>({
    item_code: '',
    qty: '',
    as_of: today(),
    schemes: [],
    choices: '',
    batch_qty: '',
    output_lot: '',
    pick: '',
    declaration_line_id: '',
    from_stock: false,
  })
  const [res, setRes] = useState<Row | null>(null)
  const [proofs, setProofs] = useState<ExportProof[]>([])
  useEffect(() => {
    if (!ex.item_code) return
    let late = false
    exportProofs(supabase).then(({ data, error }) => {
      if (late) return
      if (error) flash(errMsg(error), false)
      else setProofs(rowsOf<ExportProof>(data).filter(l => l.item_code === ex.item_code))
    })
    return () => {
      late = true
    }
  }, [supabase, ex.item_code, flash])
  const form = useRef(0) // counts the changes: an answer to an older form is not shown

  function change(to: (x: ExForm) => ExForm) {
    form.current++
    setEx(to)
    setRes(null)
  }

  async function build(commit: boolean) {
    if (!ex.item_code || !(Number(ex.qty) > 0)) {
      flash('Pick the exported goods and a quantity', false)
      return
    }
    const mine = form.current
    setBusy(true)
    const { data, error } = await exportConsumptionBuild(supabase, {
      p_tenant: null,
      p_item: ex.item_code,
      p_qty: Number(ex.qty),
      p_choices: choiceMap(ex.choices),
      p_as_of: ex.as_of || today(),
      p_schemes: ex.schemes,
      p_batch_qty: ex.batch_qty ? Number(ex.batch_qty) : null,
      p_declaration_line_id: ex.declaration_line_id || null,
      p_output_lot: ex.output_lot || null,
      p_commit: commit,
      p_lot_first: pickMap(ex.pick),
      p_from_stock: ex.from_stock,
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    if (mine === form.current) setRes(recordOf<Row>(data))
    if (commit) {
      flash('Saved. Custody written off.')
      saved()
    }
  }

  return { ex, change, res, build, proofs }
}
