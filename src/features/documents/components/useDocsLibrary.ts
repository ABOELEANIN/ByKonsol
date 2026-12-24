'use client'

import { useT, useLocale } from '@/infra/i18n/client'
import { useToast, errMsg } from '@/shared/ui/kit'
import { useState, useRef, useEffect, useMemo } from 'react'
import { appDocsList, appDocGet, appDocPublish, appDocWatchRunNow } from '../data/documents'
import { createClient } from '@/infra/supabase/client'
import { AUDS } from './DocsLibraryParts'
import type { Doc, Full, Aud, Sec } from './DocsLibraryParts'
import { unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { groupDocs } from '../lib/groupDocs'

/** Links between documents open inside this page. */
function useInnerLinks(full: Full | null, setCode: (code: string) => void) {
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = body.current
    if (!el) return
    const on = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest('a') as HTMLAnchorElement | null
      if (!a) return
      const m = /[?&]doc=([a-z0-9_]+)/.exec(a.getAttribute('href') || '')
      if (m && (a.getAttribute('href') || '').startsWith('/documentation')) {
        e.preventDefault()
        setCode(m[1])
        window.scrollTo(0, 0)
      } else if (/^https?:/.test(a.getAttribute('href') || '')) {
        a.target = '_blank'
        a.rel = 'noopener noreferrer'
      }
    }
    el.addEventListener('click', on)
    return () => el.removeEventListener('click', on)
  }, [full, setCode])
  return body
}

/** The documentation library: the list, the open document, publishing and the automatic update. */
export function useDocsLibrary() {
  const t = useT()
  const locale = useLocale()
  const { flash, node: toast } = useToast()
  const [docs, setDocs] = useState<Doc[] | null>(null)
  const [canPublish, setCanPublish] = useState(false)
  const [code, setCode] = useState<string | null>(null)
  const [full, setFull] = useState<Full | null>(null)
  const [failed, setFailed] = useState({ list: '', full: '' })
  const [round, setRound] = useState(0) // asks for the open document once more
  const latestList = useLatest()
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  const [actual, setActual] = useState(false) // slides at their real size; kept while other documents are opened
  const [view, setView] = useState<'read' | 'present'>('read')
  const [watch, setWatch] = useState<{
    last_run_at: string | null
    changed: number
    added: number
    open: number
  } | null>(null)

  const load = async () => {
    const newest = latestList()
    const answer = await appDocsList(createClient(), { p_lang: locale })
    if (!newest()) return // another language was chosen meanwhile
    setFailed(f => ({ ...f, list: unread(answer) }))
    if (answer.error) {
      if (docs) flash(errMsg(answer.error), false) // the list from before stays on the screen
      return
    }
    const { data } = answer
    const list = (data?.docs || []) as Doc[]
    setDocs(list)
    setCanPublish(!!data?.can_publish)
    setWatch(data?.watch || null)
    const want = new URLSearchParams(window.location.search).get('doc')
    setCode(c => c || (want && list.some(d => d.code === want) ? want : list[0]?.code || null))
  }
  useEffect(() => {
    load()
  }, [locale]) // eslint-disable-line react-hooks/exhaustive-deps -- loads again only for another language; load is made again on every redraw

  useEffect(() => {
    if (!code) {
      setFull(null)
      return
    }
    let live = true
    setFull(null)
    setFailed(f => ({ ...f, full: '' }))
    appDocGet(createClient(), { p_code: code, p_lang: locale }).then(answer => {
      if (!live) return
      setFailed(f => ({ ...f, full: unread(answer) }))
      setFull(answer.data as Full | null)
    })
    try {
      const u = new URL(window.location.href)
      u.searchParams.set('doc', code)
      window.history.replaceState(null, '', u.toString())
    } catch {}
    return () => {
      live = false
    }
  }, [code, locale, round])

  const body = useInnerLinks(full, setCode)

  /** Tick or untick one audience on some sections; the list and the open document follow. */
  const publish = async (ids: string[], aud: Aud, on: boolean) => {
    if (!ids.length) return
    setBusy(true)
    const { error } = await appDocPublish(createClient(), { p_section_ids: ids, p_audience: aud, p_on: on })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    const col = AUDS.find(a => a.key === aud)!.col
    const set = new Set(ids)
    const fix = (s: Sec) => (set.has(s.id) ? { ...s, [col]: on } : s)
    setDocs(ds => (ds || []).map(d => ({ ...d, sections: d.sections.map(fix) })))
    setFull(f => (f ? { ...f, sections: f.sections.map(fix) } : f))
    flash(on ? t('Published.') : t('Unpublished.'))
  }

  const checkNow = async () => {
    setBusy(true)
    const { data, error } = await appDocWatchRunNow(createClient())
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash(
      data?.queued
        ? t('Check started. Documents update by themselves in the next minutes.')
        : t('A check is already running.'),
    )
    load()
  }

  const groups = useMemo(() => groupDocs(docs || [], q, t), [docs, q, t])

  const curGroup = useMemo(() => {
    const cur = (docs || []).find(d => d.code === code)
    return cur ? { no: cur.group_no, docs: (docs || []).filter(d => d.group_no === cur.group_no) } : null
  }, [docs, code])

  return {
    toast,
    docs,
    canPublish,
    code,
    setCode,
    full,
    failed,
    load,
    readAgain: () => setRound(r => r + 1),
    busy,
    q,
    setQ,
    view,
    setView,
    actual,
    setActual,
    watch,
    body,
    publish,
    checkNow,
    groups,
    curGroup,
  }
}

export type DocsLibraryModel = ReturnType<typeof useDocsLibrary>
