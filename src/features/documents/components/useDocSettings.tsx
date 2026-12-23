'use client'
// Document settings (owner 15 Dec 2026): the Logistics Manager / Logistics Director sets the header, footer,
// company stamp and watermark of the company's generated documents, with a live output preview.
// 16 Dec: per document type (invoice, packing list, bill of lading ...) own paper size, orientation and, if wanted, own design.
import { todayIso } from '@/shared/lib/format'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { docSettingsCompanies, docSettingsCopy, docSettingsGet, docSettingsSave, uiQueue } from '../data/documents'
import { errMsg } from '@/shared/ui/kit'
import {
  renderDocument,
  withDefaults,
  paperPx,
  PAPER_MM,
  esc,
  resolveDocSettings,
  docTypesOf,
  SIG_FONTS,
  sigFontsUrl,
  currentUserName,
  type DocSettings,
  type DocTypeCfg,
  type DocPart,
  type Paper,
  type Orient,
} from '../lib/doc-letterhead'
import { Co, Got, SAMPLE, DEFAULT_LABELS, Same } from './DocSettingsClientParts'

export function useDocSettings() {
  const [supabase] = useState(() => createClient())
  const [me, setMe] = useState('')
  useEffect(() => {
    currentUserName(supabase).then(setMe, () => undefined)
  }, [supabase])
  const [cos, setCos] = useState<Co[] | null>(null)
  const [co, setCo] = useState<string>('')
  const [got, setGot] = useState<Got | null>(null)
  const [s, setS] = useState<DocSettings>({})
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState('')
  const [copyTo, setCopyTo] = useState<Set<string> | null>(null)
  const [cur, setCur] = useState<string>('') // '' = company default, else a document type key
  const [tick, setTick] = useState(0)
  const [allFonts, setAllFonts] = useState(false)
  const [tEdit, setTEdit] = useState<{ mode: 'add' | 'rename'; text: string } | null>(null)
  const sampleRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (document.getElementById('byk-sig-fonts')) return
    const l = document.createElement('link')
    l.id = 'byk-sig-fonts'
    l.rel = 'stylesheet'
    l.href = sigFontsUrl(SIG_FONTS)
    document.head.appendChild(l)
  }, [])
  const boxRef = useRef<HTMLDivElement>(null)
  const [boxW, setBoxW] = useState(560)

  useEffect(() => {
    docSettingsCompanies(supabase).then(({ data, error }) => {
      if (error) {
        setMsg(errMsg(error))
        setCos([])
        return
      }
      const l = (data || []) as Co[]
      setCos(l)
      if (l.length) setCo(c => c || l[0].id)
    })
  }, [supabase])

  const load = useCallback(
    async (id: string) => {
      setMsg('')
      setOk('')
      const { data, error } = await docSettingsGet(supabase, { p_company: id })
      if (error) {
        setMsg(errMsg(error))
        return
      }
      const g = data as Got
      setGot(g)
      const st = g.settings || {}
      if (!g.saved) {
        // first time: start from the company's own details
        const c = g.company || {}
        st.header = {
          name: c.name || g.company_name || '',
          name2: c.name_local && c.name_local !== c.name ? c.name_local : '',
          lines: [c.phone, c.email, c.tax_id ? 'Tax ID: ' + c.tax_id : ''].filter(Boolean).join('\n'),
        }
        st.footer = { center: c.name || g.company_name || '' }
      }
      setS(st)
      setDirty(false)
    },
    [supabase],
  )
  useEffect(() => {
    if (co) load(co)
  }, [co, load])

  // the preview follows the page language (hidden sample texts are translated by the app)
  useEffect(() => {
    const el = sampleRef.current
    if (!el) return
    const mo = new MutationObserver(() => setTick(t => t + 1))
    mo.observe(el, { subtree: true, characterData: true, childList: true })
    const t = setTimeout(() => setTick(x => x + 1), 600)
    return () => {
      mo.disconnect()
      clearTimeout(t)
    }
  }, [])
  useEffect(() => {
    const el = boxRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth || 560))
    ro.observe(el)
    setBoxW(el.clientWidth || 560)
    return () => ro.disconnect()
  }, [got?.company_id]) // the preview box appears only after the settings are loaded

  const tlist = docTypesOf(s)
  const tcfg: DocTypeCfg | undefined = cur ? s.types?.[cur] : undefined
  const eff = cur ? resolveDocSettings(s, cur) : s
  const v = withDefaults(eff)
  const canEdit = !!got?.can_edit
  const own = (part: DocPart) => !cur || !!tcfg?.[part]
  const touch = () => {
    setDirty(true)
    setOk('')
  }
  const setType = (patch: Partial<DocTypeCfg>) => {
    setS(p => ({ ...p, types: { ...(p.types || {}), [cur]: { ...((p.types || {})[cur] || {}), ...patch } } }))
    touch()
  }
  const set = (part: DocPart, patch: Record<string, unknown>) => {
    if (cur) {
      if (!own(part)) return
      setS(p => {
        const t = (p.types || {})[cur] || {}
        return {
          ...p,
          types: { ...(p.types || {}), [cur]: { ...t, [part]: { ...(t[part] || {}), ...patch } } },
        }
      })
    } else setS(p => ({ ...p, [part]: { ...(p[part] || {}), ...patch } }))
    touch()
  }
  // switch a part of the selected type between the company design and its own copy
  const setSame = (part: DocPart, same: boolean) => {
    setS(p => {
      const t: DocTypeCfg = { ...((p.types || {})[cur] || {}) }
      if (same) delete t[part]
      else t[part] = JSON.parse(JSON.stringify(withDefaults(p)[part]))
      return { ...p, types: { ...(p.types || {}), [cur]: t } }
    })
    touch()
  }
  const resetType = () => {
    setS(p => {
      const ty = { ...(p.types || {}) }
      delete ty[cur]
      return { ...p, types: ty }
    })
    touch()
  }
  const setTop = (patch: Partial<DocSettings>) => {
    setS(p => ({ ...p, ...patch }))
    touch()
  }
  // the company's own list of document types: add, rename, remove (owner 16 Dec 2026)
  const applyTEdit = () => {
    if (!tEdit) return
    const name = tEdit.text.trim().replace(/\s+/g, ' ')
    if (!name) return
    if (tlist.some(t => t.label.toLowerCase() === name.toLowerCase() && !(tEdit.mode === 'rename' && t.key === cur))) {
      err('There is already a document type with this name')
      return
    }
    if (tEdit.mode === 'add') {
      const key = 'custom_' + Date.now().toString(36)
      setS(p => ({ ...p, docTypes: [...docTypesOf(p), { key, label: name }] }))
      setCur(key)
    } else setS(p => ({ ...p, docTypes: docTypesOf(p).map(t => (t.key === cur ? { ...t, label: name } : t)) }))
    setTEdit(null)
    setMsg('')
    touch()
  }
  const removeType = () => {
    const t = tlist.find(x => x.key === cur)
    if (!t) return
    if (!window.confirm(`Remove the document type "${t.label}" and its settings?`)) return
    setS(p => {
      const ty = { ...(p.types || {}) }
      delete ty[cur]
      return { ...p, types: ty, docTypes: docTypesOf(p).filter(x => x.key !== cur) }
    })
    setCur('')
    touch()
  }
  const sameBox = (part: DocPart) => (cur ? <Same same={!own(part)} onChange={b => setSame(part, b)} /> : null)

  const tr = useCallback((i: number) => {
    const el = sampleRef.current?.querySelector(`[data-k="${i}"]`)
    return (el?.textContent || SAMPLE[i]).trim()
  }, [])
  const trType = useCallback(
    (k: string) => {
      const el = sampleRef.current?.querySelector(`[data-t="${k}"]`)
      return (el?.textContent || tlist.find(t => t.key === k)?.label || '').trim()
    },
    [tlist],
  )
  const sampleBody = useMemo(() => {
    void tick
    const today = todayIso()
    const rows = [
      ['1', 'Container 40 HC', '2', '3,200.00'],
      ['2', 'Customs clearance', '1', '450.00'],
      ['3', 'Inland transport', '1', '380.00'],
    ]
    return `<table style="width:100%;margin-bottom:5mm;border:0"><tr>
<td style="border:0;padding:0;vertical-align:top"><b>${esc(tr(1))}:</b> Customer Co.<br>Port Said, Egypt</td>
<td style="border:0;padding:0;text-align:end;vertical-align:top"><b>${esc(tr(2))}:</b> ${today}<br><b>${esc(tr(3))}:</b> DOC-0001</td></tr></table>
<table><thead><tr><th>${esc(tr(4))}</th><th>${esc(tr(5))}</th><th>${esc(tr(6))}</th><th>${esc(tr(7))}</th></tr></thead><tbody>
${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}
<tr><td colspan="3" style="text-align:end"><b>${esc(tr(8))}</b></td><td><b>4,030.00</b></td></tr></tbody></table>
<p style="margin-top:6mm;color:#555;font-size:9pt">${esc(tr(9))}</p>`
  }, [tick, tr])
  const lang = typeof document !== 'undefined' ? document.documentElement.lang || 'en' : 'en'
  const title = cur ? tcfg?.title || trType(cur).toLocaleUpperCase(lang) : tr(0)
  const labels = useMemo(() => {
    void tick
    return { page: tr(10), of: tr(11), printed: tr(12), by: tr(13) }
  }, [tick, tr])
  const html = useMemo(
    () =>
      renderDocument(
        { ...eff, pageNo: s.pageNo, printDate: s.printDate ?? s.footer?.date, printedBy: s.printedBy },
        { title, bodyHtml: sampleBody, lang, labels, printedBy: me },
      ),
    [eff, s.pageNo, s.printDate, s.printedBy, s.footer?.date, title, sampleBody, lang, labels, me],
  )
  const [pw, ph] = paperPx(v.paper as Paper, v.orient as Orient)
  // one scale for every paper so sizes compare truly (A5 small, A3 big); the widest normal page (297 mm) fills the box
  const [actual, setActual] = useState(false)
  const scale = actual ? 1 : Math.min(1, (boxW - 34) / paperPx('A4', 'landscape')[0])
  const [mmW, mmH] = (() => {
    const m = PAPER_MM[v.paper as Paper] || PAPER_MM.A4
    return v.orient === 'landscape' ? [m[1], m[0]] : m
  })()

  async function save() {
    if (!got) return
    setBusy(true)
    setMsg('')
    setOk('')
    const { data, error } = await docSettingsSave(supabase, { p_company: got.company_id, p_settings: s })
    setBusy(false)
    if (error) {
      setMsg(errMsg(error))
      return
    }
    setGot(data as Got)
    setDirty(false)
    setOk('Document settings saved')
    // new or renamed document type names: ask the translation service for the other languages
    const names = docTypesOf(s)
      .map(t => t.label)
      .filter(l => !DEFAULT_LABELS.has(l))
    if (names.length)
      uiQueue(supabase, { p_texts: names }).then(
        () => undefined,
        () => undefined,
      )
  }
  async function copy() {
    if (!got || !copyTo || !copyTo.size) return
    if (dirty) {
      setMsg('Save the settings first')
      return
    }
    setBusy(true)
    setMsg('')
    setOk('')
    const { data, error } = await docSettingsCopy(supabase, {
      p_from: got.company_id,
      p_to: Array.from(copyTo),
    })
    setBusy(false)
    if (error) {
      setMsg(errMsg(error))
      return
    }
    void data
    setCopyTo(null)
    setOk('Settings copied')
  }
  const err = (m: string) => {
    setMsg(m)
    setOk('')
  }
  const others = (cos || []).filter(c => c.id !== co)

  return {
    cos,
    co,
    setCo,
    got,
    dirty,
    busy,
    msg,
    ok,
    copyTo,
    setCopyTo,
    cur,
    setCur,
    allFonts,
    setAllFonts,
    tEdit,
    setTEdit,
    sampleRef,
    boxRef,
    tlist,
    tcfg,
    v,
    canEdit,
    own,
    setType,
    set,
    resetType,
    setTop,
    applyTEdit,
    removeType,
    sameBox,
    trType,
    lang,
    html,
    pw,
    ph,
    actual,
    setActual,
    scale,
    mmW,
    mmH,
    save,
    copy,
    err,
    others,
  }
}
export type DsModel = ReturnType<typeof useDocSettings>
