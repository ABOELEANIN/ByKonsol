import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { needed } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { errMsg } from '@/shared/ui/kit'
import { getReport, REGISTER_PAGE, REGISTER_MOST, type Rep, type ReportArgs } from '../data/reports'
import { downloadCsv } from '@/shared/lib/download'

const totalOf = (r: Rep) => r.shipments_total ?? r.shipments.length

/** The shipment register: searched and paged in the database, the file always holds everything that was found. */
export function useRegister(rep: Rep, args: ReportArgs) {
  const [supabase] = useState(() => createClient())
  const [q, setQ] = useState('')
  const [rows, setRows] = useState(rep.shipments)
  const [total, setTotal] = useState(totalOf(rep))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const ask = useLatest()

  /** Runs one question; a refusal is shown, and only the newest question may change the list */
  const run = useCallback(
    async (work: (page: (offset: number, size: number) => Promise<Rep>, newest: () => boolean) => Promise<void>) => {
      const newest = ask()
      const page = async (p_offset: number, p_limit: number) =>
        needed(
          await getReport(supabase, { ...args, p_section: 'shipments', p_q: q.trim() || null, p_limit, p_offset }),
        ) as Rep
      setBusy(true)
      setErr('')
      try {
        await work(page, newest)
      } catch (e) {
        if (newest()) setErr(errMsg(e))
      }
      if (newest()) setBusy(false)
    },
    [args, ask, q, supabase],
  )

  // without a search the report itself is the first page; a search starts a moment after typing stops
  useEffect(() => {
    if (!q.trim()) {
      ask()
      setBusy(false)
      setErr('')
      setRows(rep.shipments)
      setTotal(totalOf(rep))
      return
    }
    const h = setTimeout(
      () =>
        run(async (page, newest) => {
          const found = await page(0, REGISTER_PAGE)
          if (!newest()) return
          setRows(found.shipments)
          setTotal(totalOf(found))
        }),
      300,
    )
    return () => clearTimeout(h)
  }, [q, rep, ask, run])

  const more = () =>
    run(async (page, newest) => {
      const next = await page(rows.length, REGISTER_PAGE)
      if (newest()) setRows(r => [...r, ...next.shipments])
    })

  const download = () =>
    run(async (page, newest) => {
      const all: Rep['shipments'] = []
      for (let left = true; left && newest();) {
        const next = await page(all.length, REGISTER_MOST)
        all.push(...next.shipments)
        left = next.shipments.length > 0 && all.length < totalOf(next)
      }
      if (newest())
        downloadCsv(
          'shipment-register',
          all.map(({ id, ...r }) => r),
        )
    })

  return { q, setQ, rows, total, busy, err, more, download }
}
