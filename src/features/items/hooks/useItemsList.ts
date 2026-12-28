'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { sortArgs, type Sort } from '@/shared/lib/listRows'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { itemMeta, itemsPage } from '../data/items'
import { entryOf, type ItemRow, type Meta } from '../lib/itemForm'

export const PAGE = 100

/** The goods and services list: whose, the filters, one page of rows. Only the newest answer is shown. */
export function useItemsList({
  isPlatformAdmin,
  initialQ,
  initialCompany,
  flash,
}: {
  isPlatformAdmin: boolean
  initialQ?: string
  initialCompany?: string
  flash: (text: string, ok?: boolean) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const [company, setCompany] = useState(initialCompany || '')
  const [meta, setMeta] = useState<Meta | null>(null)
  const [q, setQ] = useState(initialQ || '')
  const [qx, setQx] = useState(q)
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [offset, setOffset] = useState(0)
  const [sort, setSort] = useState<Sort | null>(null)
  const [rows, setRows] = useState<ItemRow[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [why, setWhy] = useState('')
  const [edit, setEdit] = useState<{ row: ItemRow | null; meta: Meta } | null>(null)
  const [uploading, setUploading] = useState(false)
  const metaCache = useRef<Record<string, Meta>>({})
  const round = useRef({ list: 0, meta: 0, open: 0 }).current

  const tenant = company || null

  const loadMeta = useCallback(
    async (of: string | null): Promise<Meta | null> => {
      const k = of || '_'
      if (metaCache.current[k]) return metaCache.current[k]
      const { data, error } = await itemMeta(supabase, { p_tenant: of })
      if (error) {
        flash(errMsg(error), false)
        return null
      }
      metaCache.current[k] = data as Meta
      return data as Meta
    },
    [supabase, flash],
  )
  const showMeta = useCallback(async () => {
    const mine = ++round.meta
    const m = await loadMeta(tenant)
    if (mine === round.meta) setMeta(m) // without an answer nobody adds with the lists of another organization
  }, [loadMeta, tenant, round])
  useEffect(() => {
    showMeta()
  }, [showMeta])

  useEffect(() => {
    if (q === qx) return
    const t = setTimeout(() => {
      setQx(q)
      setOffset(0)
    }, 300)
    return () => clearTimeout(t)
  }, [q, qx])

  const load = useCallback(async () => {
    const mine = ++round.list
    setLoading(true)
    const { data, error } = await itemsPage(supabase, {
      p_tenant: tenant,
      p_q: qx || null,
      p_type: type || null,
      p_status: status || null,
      p_offset: offset,
      p_limit: PAGE,
      ...sortArgs(sort),
    })
    if (mine !== round.list) return
    setLoading(false)
    setWhy(error ? errMsg(error) : '') // the rows of the choice before do not stay under this one
    const page = recordOf<{ rows?: ItemRow[]; total?: number | string }>(data)
    setRows(rowsOf<ItemRow>(page?.rows))
    setTotal(Number(page?.total || 0))
  }, [supabase, tenant, qx, type, status, offset, sort, round])
  useEffect(() => {
    load()
  }, [load])

  const allView = isPlatformAdmin && !company
  return {
    ...{ supabase, flash, isPlatformAdmin, allView, tenant, meta, rows, total, loading, why, load, offset, setOffset },
    ...{ company, q, setQ, type, status, edit },
    filtered: [qx, type, status].some(Boolean),
    /** The organization's own columns, which the list of all organizations does not have */
    cols: allView ? [] : meta?.columns || [],
    ...entryOf(meta, allView),
    uploading,
    setUploading,
    sorting: {
      sort,
      set: (s: Sort | null) => {
        setSort(s)
        setOffset(0)
      },
    },
    chooseCompany: (v: string) => {
      setCompany(v)
      setOffset(0)
      setType('')
    },
    chooseType: (v: string) => {
      setType(v)
      setOffset(0)
    },
    chooseStatus: (v: string) => {
      setStatus(v)
      setOffset(0)
    },
    columnsChanged: () => {
      metaCache.current = {}
      showMeta()
    },
    open: async (row: ItemRow | null) => {
      const mine = ++round.open
      const m = await loadMeta(row && isPlatformAdmin ? row.tenant_id : tenant)
      if (m && mine === round.open) setEdit({ row, meta: m })
    },
    close: () => setEdit(null),
  }
}
export type ItemsList = ReturnType<typeof useItemsList>
