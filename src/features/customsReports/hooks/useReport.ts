import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { todayIso } from '@/shared/lib/format'
import { errMsg } from '@/shared/ui/kit'
import { customsReport } from '../data/reports'
import { type Cell, reportOf } from '../lib/reports'

type Answer = { rows: Cell[][]; more: boolean }
/** One report with its period: this year until today at first */
export function useReport(first = '') {
  const db = useMemo(() => createClient(), [])
  const [code, setCode] = useState(first)
  const [from, setFrom] = useState(() => `${todayIso().slice(0, 4)}-01-01`)
  const [to, setTo] = useState(() => todayIso())
  const [answer, setAnswer] = useState<(Answer & { code: string }) | null>(null)
  const [why, setWhy] = useState('')
  const wanted = !!reportOf(code)?.cols && !!from && !!to

  // an answer that comes after another report was chosen belongs to the other one
  const read = useCallback(
    async (on: () => boolean) => {
      if (!wanted) return
      const { data, error } = await customsReport(db, code, from, to)
      if (!on()) return
      const got = recordOf<Answer>(data)
      setWhy(error ? errMsg(error) : '')
      setAnswer(error || !got?.rows ? null : { rows: got.rows, more: !!got.more, code })
    },
    [db, wanted, code, from, to],
  )
  useEffect(() => {
    let here = true
    void read(() => here)
    return () => void (here = false)
  }, [read])
  const load = () => read(() => true)

  const open = (next: string) => {
    setWhy('')
    setCode(next)
  }
  return { code, open, from, setFrom, to, setTo, why, load, answer: answer?.code === code ? answer : null }
}
export type Shown = ReturnType<typeof useReport>
