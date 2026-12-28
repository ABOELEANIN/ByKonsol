'use client'
// The data behind the TRANSLATION AUDIT: all texts, the filters, the page, and the row that is being corrected.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { loadAllBuiltinRows } from '@/infra/i18n/dict'
import { errMsg } from '@/shared/ui/kit'
import { trAuditList12, trAuditSave12 } from '../../data/admin'
import { countStatuses, filterRows, mergeRows, pageOf, wordsOf, type LangKey, type TrRow } from '../../lib/translations'

type Flash = (message: string, ok?: boolean) => void

/** The texts: database rows (names, AI texts, corrected built-in texts) with the built-in dictionary of the app. */
function useTexts(flash: Flash) {
  const supabase = useMemo(() => createClient(), [])
  const [all, setAll] = useState<TrRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    setLoading(true)
    const db: TrRow[] = []
    for (let off = 0; off < 50000; off += 500) {
      const { data, error } = await trAuditList12(supabase, { p_limit: 500, p_offset: off })
      // a part of the corrections looks like texts nobody reviewed, and a save would put those over them
      if (error) {
        setWhy(errMsg(error))
        setLoading(false)
        return
      }
      const d = (data || {}) as { rows?: TrRow[] }
      db.push(...(d.rows || []))
      if (!d.rows || d.rows.length < 500) break
    }
    const builtin = await loadAllBuiltinRows().catch(() => ({}))
    setWhy('')
    setAll(mergeRows(db, builtin))
    setLoading(false)
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  /** Saves one text; true when it is saved. */
  async function save(en: string, words: Record<LangKey, string>, reviewed: boolean, done: string) {
    setBusy(en)
    const { error } = await trAuditSave12(supabase, { p_en: en, p_vals: words, p_reviewed: reviewed })
    setBusy('')
    if (error) {
      flash(errMsg(error), false)
      return false
    }
    try {
      sessionStorage.removeItem('byk_names')
      sessionStorage.removeItem('byk_names2')
    } catch {}
    flash(done, true)
    load()
    return true
  }
  return { all, loading, busy, save, why, load }
}

/** The filters. The words count a moment after the last key; every other filter starts at the first page. */
function useFilters() {
  const [q, setQ] = useState('')
  const [words, setWords] = useState('')
  const [kind, setKind] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(0)
  useEffect(() => {
    // nothing new was typed: the page that is open stays open
    if (q === words) return
    const t = setTimeout(() => {
      setWords(q)
      setPage(0)
    }, 300)
    return () => clearTimeout(t)
  }, [q, words])
  function choose(next: { kind?: string; status?: string }) {
    if (next.kind !== undefined) setKind(next.kind)
    if (next.status !== undefined) setStatus(next.status)
    setPage(0)
  }
  return { q, setQ, words, kind, status, choose, page, setPage }
}

export function useTranslations(flash: Flash) {
  const { all, loading, busy, save, why, load } = useTexts(flash)
  const f = useFilters()
  const { words, kind, status } = f
  const [edit, setEdit] = useState<string | null>(null)
  const [draft, setDraft] = useState(() => wordsOf())
  const found = useMemo(() => filterRows(all, { words, kind, status }), [all, words, kind, status])

  function startEdit(r: TrRow) {
    setEdit(r.en)
    setDraft(wordsOf(r))
  }
  async function saveEdit() {
    if (edit && (await save(edit, draft, true, 'Translation saved'))) setEdit(null)
  }
  /** Marks or unmarks one row; a correction that is open in another row stays open. */
  const toggleReviewed = (r: TrRow) =>
    save(r.en, wordsOf(r), !r.reviewed, r.reviewed ? 'Review removed' : 'Marked as reviewed')

  return {
    ...{ all, loading, why, load, busy, edit, draft, setDraft, startEdit, saveEdit, toggleReviewed },
    ...f,
    ...pageOf(found, f.page),
    total: found.length,
    counts: useMemo(() => countStatuses(all), [all]),
    cancelEdit: () => setEdit(null),
  }
}
export type Translations = ReturnType<typeof useTranslations>
