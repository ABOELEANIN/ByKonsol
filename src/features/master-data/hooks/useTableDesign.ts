'use client'
import { useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { errMsg } from '@/shared/ui/kit'
import { refusal } from '@/shared/ui/refusal'
import { deleteMasterList, insertMasterList, updateMasterList } from '../data/tables'
import type { Tbl } from '../components/masterTablesShared'
import { toDraft, toSave, type Draft } from '../lib/tableDesign'

/** The table that is being designed: its draft, saving it, and deleting it with its rows. */
export function useTableDesign({
  initial,
  supabase,
  flash,
  onSaved,
}: {
  initial: Tbl
  supabase: Db
  flash: (m: string, ok?: boolean) => void
  onSaved: (id: string | null) => void
}) {
  const [t, setT] = useState<Draft>(() => toDraft(initial))
  const [busy, setBusy] = useState(false)
  const isNew = !initial.id
  const up = (p: Partial<Draft>) => setT(now => ({ ...now, ...p }))

  const save = async () => {
    const { rec, problem } = toSave(t)
    if (!rec) return flash(problem, false)
    const row = { ...rec, updated_at: new Date().toISOString() }
    setBusy(true)
    const res = await (
      isNew ? insertMasterList(supabase, { ...row, source: 'custom' }) : updateMasterList(supabase, t.id, row)
    )
      .select('id')
      .single()
    setBusy(false)
    if (res.error) return flash(errMsg(res.error), false)
    flash(isNew ? `Table ${rec.code} created` : `Table ${rec.code} saved`)
    onSaved(res.data.id)
  }
  const remove = async () => {
    if (!window.confirm(`Delete table ${t.code} and ALL its rows? This cannot be undone.`)) return
    setBusy(true)
    const refused = refusal(await deleteMasterList(supabase, t.id))
    setBusy(false)
    if (refused) return flash(refused, false)
    flash(`Table ${t.code} deleted`)
    onSaved(null)
  }
  return { t, setT, up, isNew, busy, save, remove }
}

export type TableDesign = ReturnType<typeof useTableDesign>
