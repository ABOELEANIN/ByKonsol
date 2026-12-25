'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { companyRows } from '@/infra/session/companies'
import { rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useEntryMode } from '@/shared/ui/useEntryMode'
import { useWindow } from '@/shared/ui/useWindow'
import { refusal } from '@/shared/ui/refusal'
import { withCompanyCols } from '../components/CompanyColumns'
import { PLATFORM, type EditRow, type Level, type Me, type Tbl } from '../components/masterTablesShared'
import { mdxCounts, mdxMyLevels, mdxUpsertRow } from '../data/masterData'
import { allMdxTables, deleteMdxRow, findMdxRow, moveMdxRow } from '../data/tables'
import { rowValues } from '../lib/rowValues'
import { useMasterRows } from './useMasterRows'

type Props = {
  me: Me
  only?: string[]
  initial?: string
  initialQ?: string
  flash: (text: string, ok?: boolean) => void
}

const isOwn = ({ scope, tenant_id }: Tbl, me: Me) => scope === 'company' && (!tenant_id || tenant_id === me.tenant_id)

/** What this person may do with the rows of a list. */
function rightsOn(sel: Tbl | null, me: Me, levels: Record<string, Level>) {
  const mine = me.isPlatformAdmin ? '' : me.tenant_id
  if (!sel) return { canWrite: false, writeTenant: mine, perOrganization: false }
  const ofCompany = sel.scope === 'company'
  return {
    canWrite: me.isPlatformAdmin || (levels[sel.id] === 'O' && isOwn(sel, me)),
    /** the organization a new row belongs to */
    writeTenant: sel.scope === 'portal' ? PLATFORM : sel.tenant_id || mine,
    /** an admin sees the rows of every organization in one list */
    perOrganization: ofCompany && me.isPlatformAdmin && !sel.tenant_id,
  }
}

const sharedWith = (edit: EditRow) => ({ assigned_tenants: edit.at || [], assigned_departments: edit.ad || [] })

/** Saves the open row; gives back what went wrong, or null */
async function store(
  supabase: ReturnType<typeof createClient>,
  t: Tbl,
  edit: EditRow,
  now: { data: EditRow['data']; key: string },
) {
  const old = edit.row
  const share = sharedWith(edit)
  if (old?.row_key !== now.key) {
    const { data: exists, error } = await findMdxRow(supabase, t.id, edit.tenant, now.key)
    if (error) return errMsg(error)
    if (exists) return `${now.key} already exists`
  }
  if (old && old.row_key !== now.key) {
    const from = { table: t.id, tenant: old.tenant_id, key: old.row_key }
    return refusal(await moveMdxRow(supabase, from, { row_key: now.key, data: now.data, ...share })) || null
  }
  const { error } = await mdxUpsertRow(supabase, {
    p_row: {
      table_id: t.id,
      tenant_id: edit.tenant,
      row_key: now.key,
      data: now.data,
      updated_at: new Date().toISOString(),
      ...share,
    },
  })
  return error ? errMsg(error) : null
}

export function useMasterTables({ me, only, initial, initialQ, flash }: Props) {
  const supabase = useMemo(() => createClient(), [])
  const [tables, setTables] = useState<Tbl[]>([])
  const [asked, setAsked] = useState(false)
  const [failed, setFailed] = useState('')
  const [counts, setCounts] = useState<Record<string, number> | null>(null)
  const [levels, setLevels] = useState<Record<string, Level>>({})
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([])
  const [selId, setSelId] = useState<string | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  const form = useWindow<EditRow>()
  const design = useWindow<Tbl>()
  const list = useMasterRows(supabase, selId)
  const { setQ, loadRows } = list
  const sel = tables.find(t => t.id === selId) || null

  const rights = rightsOn(sel, me, levels)
  // locations & sites come in as the organization chose; every other list by hand
  const isLocations = sel?.code === 'LOC'
  const ways = useEntryMode(isLocations ? rights.writeTenant : '', 'LOC', flash)

  const loadTables = useCallback(async () => {
    // counting every list takes seconds: the numbers fill in later, the lists do not wait for them
    mdxCounts(supabase).then(({ data: c }) => {
      if (c) setCounts(Object.fromEntries(c.map(r => [r.table_id, Number(r.n)])))
    })
    const [t, l] = await Promise.all([allMdxTables(supabase), mdxMyLevels(supabase)])
    const error = t.error || l.error
    setFailed(error ? errMsg(error) : '')
    setAsked(true)
    if (error) return
    let all = (await withCompanyCols(supabase, rowsOf<Tbl>(t.data), me.tenant_id)) as Tbl[]
    if (only?.length)
      all = all.filter(x => only.includes(x.code)).sort((a, b) => only.indexOf(a.code) - only.indexOf(b.code))
    setTables(all)
    setLevels(Object.fromEntries((l.data || []).map(r => [r.table_id, r.lvl])))
    // the first list to show: the one in the address, or the first
    const start = all.find(x => x.code === initial?.toUpperCase()) || all[0]
    setSelId(id => id ?? start?.id ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the person and the chosen lists stay the same while the screen is open
  }, [supabase])

  useEffect(() => {
    if (initialQ) setQ(initialQ)
    loadTables()
    if (me.isPlatformAdmin)
      companyRows(supabase)
        .select('id, name, is_platform')
        .neq('account_type', 'none')
        .order('is_platform', { ascending: false })
        .order('name', { ascending: true })
        .then(({ data, error }) => {
          if (error) flash(errMsg(error), false)
          setCompanies((data || []) as typeof companies)
        })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once when the screen opens; the address gives only the first list and search
  }, [])

  const changed = () => {
    loadRows()
    loadTables()
  }

  async function saveRow() {
    const edit = form.row
    if (!sel || !edit || busy) return
    const now = rowValues(sel, edit)
    if ('wrong' in now) return flash(now.wrong, false)
    await form.save(async () => {
      setBusy(true)
      const wrong = await store(supabase, sel, edit, now)
      setBusy(false)
      if (wrong) flash(wrong, false)
      else {
        flash(edit.row ? `Saved ${now.key}` : `Added ${now.key}`)
        changed()
      }
      return !wrong
    })
  }

  async function deleteRow() {
    const row = form.row?.row
    if (!sel || !row || busy) return
    if (!window.confirm(`Delete ${row.row_key} from ${sel.title}?`)) return
    await form.save(async () => {
      setBusy(true)
      const wrong = refusal(await deleteMdxRow(supabase, sel.id, row.tenant_id, row.row_key))
      setBusy(false)
      if (wrong) flash(wrong, false)
      else {
        flash('Deleted')
        changed()
      }
      return !wrong
    })
  }

  return {
    supabase,
    only,
    tables,
    asked,
    failed,
    loadTables,
    counts,
    levels,
    companies,
    companyName: (id: string) => {
      if (id === PLATFORM) return 'Portal'
      return companies.find(c => c.id === id)?.name || (id === me.tenant_id ? me.organization_name : '—')
    },
    sel,
    choose: (id: string) => {
      setSelId(id)
      setQ('')
    },
    ...list,
    ...rights,
    canWrite: rights.canWrite && ways.manual,
    canUpload: isLocations && rights.canWrite && ways.source,
    entryMode: ways.mode,
    uploading,
    setUploading,
    form,
    busy,
    saveRow,
    deleteRow,
    design,
    designed: async (id?: string | null) => {
      design.close()
      await loadTables()
      if (id) setSelId(id)
      loadRows()
    },
    importOpen,
    setImportOpen,
    changed,
  }
}
export type MasterTablesM = ReturnType<typeof useMasterTables>
