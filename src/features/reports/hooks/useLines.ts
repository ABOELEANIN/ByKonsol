import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { downloadCsv } from '@/shared/lib/download'
import { useLatest } from '@/shared/lib/useLatest'
import { errMsg } from '@/shared/ui/kit'
import { orderLines } from '../data/lines'
import { asked, FILE_MOST, linesFile, NO_FILTER, PAGE, type Answer, type Filter } from '../lib/lines'

/** The report ORDER LINES: its filters, the page that is shown, and the file with everything that fits */
export function useLines(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [filter, setFilter] = useState<Filter>(NO_FILTER)
  const [start, go] = useState(0)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const latest = useLatest()

  const load = useCallback(async () => {
    const mine = latest()
    const { data, error } = await orderLines(db, asked(filter, start, PAGE))
    if (!mine()) return
    setWhy(error ? errMsg(error) : '')
    if (!error) setAnswer(recordOf<Answer>(data))
  }, [db, filter, start, latest])
  // a word that is being typed is asked for when the person pauses
  useEffect(() => {
    const wait = setTimeout(() => void load(), 250)
    return () => clearTimeout(wait)
  }, [load])

  return {
    ...{ filter, start, go, answer, why, load, busy },
    set: (part: Partial<Filter>) => {
      go(0)
      setFilter(f => ({ ...f, ...part }))
    },
    file: async () => {
      setBusy(true)
      const { data, error } = await orderLines(db, asked(filter, 0, FILE_MOST))
      setBusy(false)
      if (error) return flash(errMsg(error), false)
      const all = recordOf<Answer>(data)
      if (!all) return
      await downloadCsv('order-lines', linesFile(all.rows))
      if (all.all > all.rows.length) flash('The file holds the first 5000 lines. Set a filter for the others.', false)
    },
  }
}
export type Lines = ReturnType<typeof useLines>
