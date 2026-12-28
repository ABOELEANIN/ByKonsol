import { useCallback, useEffect, useRef, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { sortArgs, type Sort } from '@/shared/lib/listRows'
import { errMsg } from '@/shared/ui/kit'
import { PAGE, type Row } from '../components/masterTablesShared'
import { mdxPageBy } from '../data/masterData'

type Page = { of: string | null; rows: Row[]; total: number }

/** One page of rows of the chosen list. Rows of another list, and answers that come too late, are not shown. */
export function useMasterRows(supabase: Db, table: string | null) {
  const [q, setQ] = useState('')
  const [offset, setOffset] = useState(0)
  const [sort, setSort] = useState<Sort | null>(null)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState('')
  const [page, setPage] = useState<Page>({ of: null, rows: [], total: 0 })
  const asked = useRef(0)

  const loadRows = useCallback(async () => {
    const mine = ++asked.current
    if (!table) return
    setLoading(true)
    setFailed('')
    const { data, error } = await mdxPageBy(supabase, {
      p_table: table,
      p_q: q.trim(),
      p_offset: offset,
      p_limit: PAGE,
      p_tenant: null,
      ...sortArgs(sort),
    })
    if (mine !== asked.current) return
    setLoading(false)
    if (error) {
      setFailed(errMsg(error))
      return
    }
    const got = (data || []) as (Row & { total: number | string })[]
    if (!got.length && offset > 0) {
      setOffset(Math.max(0, offset - PAGE)) // the last row of this page is gone
      return
    }
    const rows = got.map(x => ({
      tenant_id: x.tenant_id,
      row_key: x.row_key,
      data: x.data || {},
      updated_at: x.updated_at,
      assigned_tenants: x.assigned_tenants || [],
      assigned_departments: x.assigned_departments || [],
    }))
    setPage({ of: table, rows, total: got.length ? Number(got[0].total) : 0 })
  }, [supabase, table, q, offset, sort])

  useEffect(() => {
    const h = setTimeout(loadRows, q ? 300 : 0)
    return () => clearTimeout(h)
  }, [loadRows, q])
  useEffect(() => {
    setOffset(0)
  }, [table, q, sort])
  useEffect(() => {
    setSort(null)
  }, [table])

  const mine = page.of === table
  return {
    q,
    setQ,
    offset,
    setOffset,
    sorting: { sort, set: setSort },
    loading: loading || !mine,
    rowsFailed: failed,
    rows: mine ? page.rows : [],
    total: mine ? page.total : 0,
    loadRows,
  }
}
