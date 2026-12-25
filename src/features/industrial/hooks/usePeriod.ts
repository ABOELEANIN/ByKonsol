import { useCallback, useEffect, useState } from 'react'
import { rowsOf } from '@/shared/lib/answers'
import { todayIso } from '@/shared/lib/format'
import { errMsg } from '@/shared/ui/kit'

type Answer = PromiseLike<{ data: unknown; error: unknown }>

/** Two days and the rows between them. Asked again when a day changes; an answer that comes too late is left out. */
export function usePeriod<T>(ask: (from: string, to: string) => Answer) {
  const today = todayIso()
  const [from, setFrom] = useState(`${today.slice(0, 4)}-01-01`)
  const [to, setTo] = useState(today)
  const [rows, setRows] = useState<T[] | null>(null)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await ask(from, to)
    return { rows: error ? [] : rowsOf<T>(data), why: error ? errMsg(error) : '' }
  }, [ask, from, to])
  const show = useCallback((a: { rows: T[]; why: string }) => {
    setWhy(a.why)
    if (!a.why) setRows(a.rows)
  }, [])
  useEffect(() => {
    let late = false
    void load().then(a => late || show(a))
    return () => {
      late = true
    }
  }, [load, show])
  return { from, setFrom, to, setTo, rows, why, again: () => void load().then(show) }
}
