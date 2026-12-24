import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf, unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { partnerMyCustomers, partnerRows, partnerTables } from '../data/partnerData'
import { CODES, type Customer, type Row, type Rows, type Tbl } from '../lib/partnerRows'

/** The customers that have linked this external organization, and its own rows at the chosen one. */
export function usePartnerData() {
  const supabase = useMemo(() => createClient(), [])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [tables, setTables] = useState<Tbl[]>([])
  const [cust, setCust] = useState('')
  const [rows, setRows] = useState<Rows>({ PRB: [], PDP: [], PUS: [] })
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState('')
  const ask = useLatest()

  const start = useCallback(async () => {
    const [mine, lists] = await Promise.all([partnerMyCustomers(supabase), partnerTables(supabase)])
    const why = unread(mine, lists)
    const list = rowsOf<Customer>(mine.data)
    setFailed(why)
    setCustomers(list)
    setTables(rowsOf<Tbl>(lists.data))
    if (list.length && !why) setCust(list[0].tenant_id)
    else setLoading(false)
  }, [supabase])
  useEffect(() => {
    start()
  }, [start])

  const load = useCallback(async () => {
    if (!cust) return
    const newest = ask()
    setLoading(true)
    const all = await Promise.all(CODES.map(code => partnerRows(supabase, { p_tenant: cust, p_code: code })))
    if (!newest()) return // another customer was chosen meanwhile
    const [PRB, PDP, PUS] = all.map(a => rowsOf<Row>(a.data))
    setFailed(unread(...all))
    setRows({ PRB, PDP, PUS })
    setLoading(false)
  }, [ask, cust, supabase])
  useEffect(() => {
    load()
  }, [load])

  // without a chosen customer the first reading failed, so everything is read again
  const again = cust ? load : start
  return { customers, tables, rows, cust, setCust, loading, failed, again, load }
}
