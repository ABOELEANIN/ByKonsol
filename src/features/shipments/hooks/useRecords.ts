import { useRouter } from '@/shared/lib/nav'
import { useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { createClient } from '@/infra/supabase/client'
import { errMsg, useToast } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import { saveRecord } from '../data/shipments'
import { formOf, type RecordKind, type Records } from '../lib/records'

type Open = { records: Records; values: Values }
/** The lists that a tab of a shipment keeps itself: one window for the line that is written */
export function useRecords(shipment: string) {
  const router = useRouter()
  const { flash, node } = useToast()
  const [busy, setBusy] = useState(false)
  const form = useWindow<Open>()

  async function send(p: Values) {
    setBusy(true)
    const { error } = await saveRecord(createClient(), { ...p, shipment })
    setBusy(false)
    flash(error ? errMsg(error) : 'Saved', !error)
    if (!error) router.refresh()
    return !error
  }
  return {
    ...{ form, busy, node },
    open: (records: Records, line?: Values) => form.open({ records, values: formOf(records, line) }),
    save: ({ records, values }: Open) => form.save(() => send({ ...values, kind: records.kind, action: 'SAVE' })),
    remove: (kind: RecordKind, id: string, note: string) => send({ kind, id, note, action: 'REMOVE' }),
  }
}
export type RecordsPage = ReturnType<typeof useRecords>
