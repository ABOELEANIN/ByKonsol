'use client'
// Document settings (owner 15 Dec 2026): the Logistics Manager / Logistics Director sets the header, footer,
// company stamp and watermark of the company's generated documents, with a live output preview.
// 16 Dec: per document type (invoice, packing list, bill of lading ...) own paper size, orientation and, if wanted, own design.
import { errorText } from '@/shared/lib/format'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createClient } from '@/infra/supabase/client'
import { docSettingsCompanies, docSettingsCopy, docSettingsGet, docSettingsSave, uiQueue } from '../data/documents'
import { Btn, C, exo, mono, errMsg } from '@/shared/ui/kit'
import {
  renderDocument,
  printHtml,
  withDefaults,
  paperPx,
  PAPER_MM,
  esc,
  resolveDocSettings,
  docTypesOf,
  PAPERS,
  SIG_FONTS,
  sigFont,
  sigFontCss,
  sigFontsUrl,
  currentUserName,
  type DocSettings,
  type DocTypeCfg,
  type DocPart,
  type Paper,
  type Orient,
} from '../lib/doc-letterhead'

const ACC = '#0EA5E9'
const lab: CSSProperties = {
  fontFamily: "'Poppins',sans-serif",
  fontSize: 11,
  letterSpacing: '0.08em',
  color: C.sec,
  textTransform: 'uppercase',
}
const card: CSSProperties = {
  background: C.surface,
  border: `1px solid ${C.border}`,
  borderRadius: 10,
  padding: 14,
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
}
const inp: CSSProperties = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '6px 10px',
  fontFamily: exo,
  fontSize: 13,
  width: '100%',
  boxSizing: 'border-box',
}
const chk: CSSProperties = {
  display: 'flex',
  gap: 6,
  alignItems: 'center',
  fontFamily: exo,
  fontSize: 12,
  color: C.sec,
}
const row: CSSProperties = { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }
type Co = { id: string; name: string }
type Got = {
  company_id: string
  company_name: string
  can_edit: boolean
  settings: DocSettings
  saved: boolean
  updated_at: string | null
  company: { name?: string; name_local?: string; tax_id?: string; email?: string; phone?: string; country?: string }
}

// Sample document texts: shown hidden on the page so the app's translation layer turns them into the user's language
const SAMPLE = [
  'SAMPLE DOCUMENT',
  'To',
  'Date',
  'Reference',
  'Item',
  'Description',
  'Quantity',
  'Amount',
  'Total',
  'This is a preview. Every document the app generates for this organization uses this header, footer, stamp and watermark.',
  'Page',
  'of',
  'Printed',
  'Printed by',
]

function Fld({ label, children, w }: { label: string; children: ReactNode; w?: number | string }) {
  return (
    <label
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        flex: w ? `0 0 ${typeof w === 'number' ? w + 'px' : w}` : '1 1 0px',
        minWidth: w ? 0 : 'min(180px, 100%)',
      }}
    >
      <span style={lab}>{label}</span>
      {children}
    </label>
  )
}
function Sec({
  title,
  children,
  on,
  setOn,
  same,
  locked,
}: {
  title: string
  children: ReactNode
  on?: boolean
  setOn?: (v: boolean) => void
  same?: ReactNode
  locked?: boolean
}) {
  return (
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ ...lab, color: ACC, fontSize: 12 }}>{title}</span>
        <span style={{ marginInlineStart: 'auto', display: 'flex', gap: 14, alignItems: 'center' }}>
          {same}
          {setOn && !locked && (
            <label
              style={{ display: 'flex', gap: 6, alignItems: 'center', fontFamily: exo, fontSize: 12, color: C.sec }}
            >
              <input type="checkbox" checked={!!on} onChange={e => setOn(e.target.checked)} />
              Show
            </label>
          )}
        </span>
      </div>
      {locked ? (
        <div style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>
          This document type uses the organization default. Untick the box to give it its own.
        </div>
      ) : (
        (on === undefined || on) && children
      )}
    </div>
  )
}

/** Reads a picture and makes it small enough to keep with the settings (keeps transparency). */
function readImage(file: File, max = 900): Promise<string> {
  return new Promise((res, rej) => {
    if (!/^image\/(png|jpe?g|webp|gif|svg\+xml)$/.test(file.type)) {
      rej(new Error('Use a PNG, JPG, WEBP, GIF or SVG picture'))
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      rej(new Error('The picture is larger than 8 MB'))
      return
    }
    const fr = new FileReader()
    fr.onerror = () => rej(new Error('This file cannot be read'))
    fr.onload = () => {
      const src = String(fr.result || '')
      if (file.type === 'image/svg+xml') {
        if (src.length > 600000) rej(new Error('The picture is larger than 8 MB'))
        else res(src)
        return
      }
      const im = new Image()
      im.onerror = () => rej(new Error('This file cannot be read'))
      im.onload = () => {
        const k = Math.min(1, max / Math.max(im.width, im.height))
        const cv = document.createElement('canvas')
        cv.width = Math.max(1, Math.round(im.width * k))
        cv.height = Math.max(1, Math.round(im.height * k))
        const cx = cv.getContext('2d')
        if (!cx) {
          res(src)
          return
        }
        cx.drawImage(im, 0, 0, cv.width, cv.height)
        const png = cv.toDataURL('image/png')
        res(file.type === 'image/jpeg' && png.length > 400000 ? cv.toDataURL('image/jpeg', 0.88) : png)
      }
      im.src = src
    }
    fr.readAsDataURL(file)
  })
}

function Pic({
  label,
  value,
  onChange,
  onError,
  disabled,
}: {
  label: string
  value?: string
  onChange: (v: string) => void
  onError: (m: string) => void
  disabled?: boolean
}) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <Fld label={label} w={190}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <div
          style={{
            width: 64,
            height: 44,
            border: `1px dashed ${C.border}`,
            borderRadius: 6,
            background: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          {value ? (
            <img src={value} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
          ) : (
            <span style={{ fontFamily: mono, fontSize: 10, color: '#999' }}>—</span>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Btn small variant="ghost" color={ACC} disabled={disabled} onClick={() => ref.current?.click()}>
            {value ? 'CHANGE' : 'UPLOAD'}
          </Btn>
          {value && (
            <Btn small variant="ghost" color={C.red} disabled={disabled} onClick={() => onChange('')}>
              REMOVE
            </Btn>
          )}
        </div>
        <input
          ref={ref}
          type="file"
          hidden
          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
          onChange={async e => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              onChange(await readImage(f))
            } catch (x) {
              onError(errorText(x) || 'This file cannot be read')
            }
          }}
        />
      </div>
    </Fld>
  )
}

const DEFAULT_LABELS = new Set(docTypesOf(null).map(t => t.label))
const PAPER_LABEL: Record<string, string> = { A4: 'A4', Letter: 'Letter', A5: 'A5', A3: 'A3', Legal: 'Legal' }

/** "Same as company default" switch shown on a part while a document type is being edited. */
function Same({ same, onChange }: { same: boolean; onChange: (v: boolean) => void }) {
  return (
    <label
      style={{
        display: 'flex',
        gap: 6,
        alignItems: 'center',
        fontFamily: exo,
        fontSize: 12,
        color: same ? ACC : C.sec,
      }}
    >
      <input type="checkbox" checked={same} onChange={e => onChange(e.target.checked)} />
      Same as organization default
    </label>
  )
}

export default function DocSettingsClient() {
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
    docSettingsCompanies(supabase).then(({ data, error }: any) => {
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
    const today = new Date().toISOString().slice(0, 10)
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

  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 1500 }}>
      <div
        ref={sampleRef}
        aria-hidden
        style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0, pointerEvents: 'none' }}
      >
        {SAMPLE.map((t, i) => (
          <span key={i} data-k={i}>
            {t}
          </span>
        ))}
        {tlist.map(t => (
          <span key={t.key} data-t={t.key}>
            {t.label}
          </span>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 20,
              fontWeight: 600,
              color: C.text,
              letterSpacing: '0.04em',
            }}
          >
            DOCUMENT SETTINGS
          </div>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
            Header, footer, organization stamp and watermark of the documents the app generates for this organization.
          </div>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
            Set the organization default once, then give each document type its own paper size, orientation and, if
            needed, its own design.
          </div>
        </div>
        <div style={{ marginInlineStart: 'auto', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {cos && cos.length > 1 && (
            <select
              value={co}
              onChange={e => {
                if (dirty && !window.confirm('Leave without saving?')) return
                setCur('')
                setCo(e.target.value)
              }}
              style={{ ...inp, width: 'auto' }}
            >
              {cos.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          {cos && cos.length === 1 && (
            <span style={{ fontFamily: exo, fontSize: 14, color: C.text }}>{cos[0].name}</span>
          )}
          <Btn
            small
            variant="ghost"
            color={C.sec}
            disabled={!got}
            onClick={() => {
              if (!printHtml(html)) err('Allow pop-ups for this site to print')
            }}
          >
            PRINT TEST PAGE
          </Btn>
          {canEdit && others.length > 0 && (
            <Btn small variant="ghost" color={ACC} disabled={busy || !got?.saved} onClick={() => setCopyTo(new Set())}>
              COPY TO OTHER ORGANIZATIONS
            </Btn>
          )}
          {canEdit && (
            <Btn small color="#22C55E" disabled={busy || !dirty} onClick={save}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          )}
        </div>
      </div>
      {msg && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{msg}</div>}
      {ok && <div style={{ fontFamily: exo, fontSize: 13, color: '#22C55E' }}>{ok}</div>}
      {cos && !cos.length && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
          Only the Logistics Manager of an organization can set up its document settings. A Logistics Director can do it
          while acting as that Logistics Manager.
        </div>
      )}
      {copyTo && (
        <div style={{ ...card, borderColor: ACC }}>
          <span style={lab}>Copy these settings to</span>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            {others.map(c => (
              <label
                key={c.id}
                style={{ display: 'flex', gap: 6, alignItems: 'center', fontFamily: exo, fontSize: 13, color: C.text }}
              >
                <input
                  type="checkbox"
                  checked={copyTo.has(c.id)}
                  onChange={e =>
                    setCopyTo(p => {
                      const n = new Set(p || [])
                      if (e.target.checked) n.add(c.id)
                      else n.delete(c.id)
                      return n
                    })
                  }
                />
                {c.name}
              </label>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn small color={ACC} disabled={busy || !copyTo.size} onClick={copy}>
              COPY
            </Btn>
            <Btn small variant="ghost" color={C.sec} onClick={() => setCopyTo(null)}>
              CANCEL
            </Btn>
          </div>
        </div>
      )}
      {got && (
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <fieldset
            disabled={!canEdit}
            style={{
              flex: '1 1 460px',
              minWidth: 320,
              border: 0,
              padding: 0,
              margin: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            {!canEdit && (
              <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
                You can see these settings but not change them.
              </div>
            )}
            <Sec title="DOCUMENT TYPE">
              <Fld label="Settings for">
                <select style={inp} value={cur} onChange={e => setCur(e.target.value)}>
                  <option value="">Organization default (all documents)</option>
                  {tlist.map(t => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </Fld>
              {canEdit && !tEdit && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Btn small variant="ghost" color={ACC} onClick={() => setTEdit({ mode: 'add', text: '' })}>
                    + ADD DOCUMENT TYPE
                  </Btn>
                  {cur && (
                    <Btn
                      small
                      variant="ghost"
                      color={C.sec}
                      onClick={() => setTEdit({ mode: 'rename', text: tlist.find(t => t.key === cur)?.label || '' })}
                    >
                      RENAME
                    </Btn>
                  )}
                  {cur && (
                    <Btn small variant="ghost" color={C.red} onClick={removeType}>
                      REMOVE
                    </Btn>
                  )}
                </div>
              )}
              {tEdit && (
                <div style={row}>
                  <Fld label={tEdit.mode === 'add' ? 'Name of the new document type' : 'New name'}>
                    <input
                      autoFocus
                      style={inp}
                      value={tEdit.text}
                      maxLength={80}
                      onChange={e => setTEdit({ ...tEdit, text: e.target.value })}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          applyTEdit()
                        }
                        if (e.key === 'Escape') setTEdit(null)
                      }}
                    />
                  </Fld>
                  <Btn small color={ACC} disabled={!tEdit.text.trim()} onClick={applyTEdit}>
                    {tEdit.mode === 'add' ? 'ADD' : 'RENAME'}
                  </Btn>
                  <Btn small variant="ghost" color={C.sec} onClick={() => setTEdit(null)}>
                    CANCEL
                  </Btn>
                </div>
              )}
            </Sec>
            <Sec title={cur ? 'PAGE OF THIS DOCUMENT TYPE' : 'PAGE'}>
              {cur ? (
                <>
                  <div style={row}>
                    <Fld label="Paper size" w={190}>
                      <select
                        style={inp}
                        value={tcfg?.paper || ''}
                        onChange={e => setType({ paper: e.target.value as Paper | '' })}
                      >
                        <option value="">Same as organization default</option>
                        {PAPERS.map(p => (
                          <option key={p} value={p}>
                            {PAPER_LABEL[p]}
                          </option>
                        ))}
                      </select>
                    </Fld>
                    <Fld label="Orientation" w={190}>
                      <select
                        style={inp}
                        value={tcfg?.orient || ''}
                        onChange={e => setType({ orient: e.target.value as Orient | '' })}
                      >
                        <option value="">Same as organization default</option>
                        <option value="portrait">Portrait</option>
                        <option value="landscape">Landscape</option>
                      </select>
                    </Fld>
                  </div>
                  <Fld label="Document title (leave empty for the standard name)">
                    <input
                      style={inp}
                      value={tcfg?.title || ''}
                      onChange={e => setType({ title: e.target.value })}
                      placeholder={trType(cur).toLocaleUpperCase(lang)}
                    />
                  </Fld>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>
                      Text direction, main color, page numbers and print date come from the organization default.
                    </span>
                    {tcfg && (
                      <span style={{ marginInlineStart: 'auto' }}>
                        <Btn small variant="ghost" color={C.red} onClick={resetType}>
                          RESET TO ORGANIZATION DEFAULT
                        </Btn>
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <div style={row}>
                  <Fld label="Paper size" w={120}>
                    <select style={inp} value={v.paper} onChange={e => setTop({ paper: e.target.value as Paper })}>
                      {PAPERS.map(p => (
                        <option key={p} value={p}>
                          {PAPER_LABEL[p]}
                        </option>
                      ))}
                    </select>
                  </Fld>
                  <Fld label="Orientation" w={140}>
                    <select style={inp} value={v.orient} onChange={e => setTop({ orient: e.target.value as Orient })}>
                      <option value="portrait">Portrait</option>
                      <option value="landscape">Landscape</option>
                    </select>
                  </Fld>
                  <Fld label="Text direction" w={170}>
                    <select style={inp} value={v.dir} onChange={e => setTop({ dir: e.target.value as 'ltr' | 'rtl' })}>
                      <option value="ltr">Left to right</option>
                      <option value="rtl">Right to left</option>
                    </select>
                  </Fld>
                  <Fld label="Main color" w={120}>
                    <input
                      type="color"
                      style={{ ...inp, padding: 2, height: 32 }}
                      value={v.accent}
                      onChange={e => setTop({ accent: e.target.value })}
                    />
                  </Fld>
                </div>
              )}
              {!cur && (
                <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
                  <label style={chk}>
                    <input
                      type="checkbox"
                      checked={v.pageNo !== false}
                      onChange={e => setTop({ pageNo: e.target.checked })}
                    />
                    Page numbers at the bottom (Page 1 of 3)
                  </label>
                  <label style={chk}>
                    <input
                      type="checkbox"
                      checked={!!v.printDate}
                      onChange={e => setTop({ printDate: e.target.checked })}
                    />
                    Print date and time with time zone, bottom right
                  </label>
                  <label style={chk}>
                    <input
                      type="checkbox"
                      checked={v.printedBy !== false}
                      onChange={e => setTop({ printedBy: e.target.checked })}
                    />
                    Name of the person who printed, bottom left
                  </label>
                </div>
              )}
            </Sec>
            <Sec
              title="HEADER"
              on={v.header.show !== false}
              setOn={b => set('header', { show: b })}
              same={sameBox('header')}
              locked={!own('header')}
            >
              <div style={row}>
                <Pic
                  label="Logo"
                  value={v.header.logo}
                  onChange={x => set('header', { logo: x })}
                  onError={err}
                  disabled={!canEdit}
                />
                <Pic
                  label="Second logo"
                  value={v.header.logo2}
                  onChange={x => set('header', { logo2: x })}
                  onError={err}
                  disabled={!canEdit}
                />
              </div>
              <div style={row}>
                <Fld label="Layout" w={200}>
                  <select style={inp} value={v.header.layout} onChange={e => set('header', { layout: e.target.value })}>
                    <option value="split">Logo left, details right</option>
                    <option value="left">Everything on the left</option>
                    <option value="center">Centered</option>
                    <option value="right">Everything on the right</option>
                  </select>
                </Fld>
                <Fld label="Logo height (mm)" w={130}>
                  <input
                    type="number"
                    min={8}
                    max={40}
                    style={inp}
                    value={v.header.logoH ?? 18}
                    onChange={e => set('header', { logoH: Number(e.target.value) })}
                  />
                </Fld>
                <label
                  style={{
                    display: 'flex',
                    gap: 6,
                    alignItems: 'center',
                    fontFamily: exo,
                    fontSize: 12,
                    color: C.sec,
                    paddingBottom: 8,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={!!v.header.line}
                    onChange={e => set('header', { line: e.target.checked })}
                  />
                  Line under the header
                </label>
              </div>
              <div style={row}>
                <Fld label="Organization name">
                  <input
                    style={inp}
                    value={v.header.name || ''}
                    onChange={e => set('header', { name: e.target.value })}
                  />
                </Fld>
                <Fld label="Second name (other language)">
                  <input
                    style={inp}
                    value={v.header.name2 || ''}
                    onChange={e => set('header', { name2: e.target.value })}
                  />
                </Fld>
              </div>
              <Fld label="Address and contact lines (one per line)">
                <textarea
                  rows={4}
                  style={{ ...inp, resize: 'vertical' }}
                  value={v.header.lines || ''}
                  onChange={e => set('header', { lines: e.target.value })}
                  placeholder={'12 Port Road, Port Said, Egypt\n+20 66 000 0000 · info@company.com'}
                />
              </Fld>
            </Sec>
            <Sec
              title="FOOTER"
              on={v.footer.show !== false}
              setOn={b => set('footer', { show: b })}
              same={sameBox('footer')}
              locked={!own('footer')}
            >
              <div style={row}>
                <Fld label="Left">
                  <textarea
                    rows={3}
                    style={{ ...inp, resize: 'vertical' }}
                    value={v.footer.left || ''}
                    onChange={e => set('footer', { left: e.target.value })}
                  />
                </Fld>
                <Fld label="Center">
                  <textarea
                    rows={3}
                    style={{ ...inp, resize: 'vertical' }}
                    value={v.footer.center || ''}
                    onChange={e => set('footer', { center: e.target.value })}
                  />
                </Fld>
                <Fld label="Right">
                  <textarea
                    rows={3}
                    style={{ ...inp, resize: 'vertical' }}
                    value={v.footer.right || ''}
                    onChange={e => set('footer', { right: e.target.value })}
                  />
                </Fld>
              </div>
              <div style={row}>
                <Pic
                  label="Footer logo"
                  value={v.footer.logo}
                  onChange={x => set('footer', { logo: x })}
                  onError={err}
                  disabled={!canEdit}
                />
                <label
                  style={{
                    display: 'flex',
                    gap: 6,
                    alignItems: 'center',
                    fontFamily: exo,
                    fontSize: 12,
                    color: C.sec,
                    paddingBottom: 8,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={!!v.footer.line}
                    onChange={e => set('footer', { line: e.target.checked })}
                  />
                  Line above the footer
                </label>
              </div>
            </Sec>
            <Sec
              title="ORGANIZATION STAMP"
              on={!!v.stamp.show}
              setOn={b => set('stamp', { show: b })}
              same={sameBox('stamp')}
              locked={!own('stamp')}
            >
              <div style={row}>
                <Pic
                  label="Stamp picture"
                  value={v.stamp.image}
                  onChange={x => set('stamp', { image: x })}
                  onError={err}
                  disabled={!canEdit}
                />
                <Fld label="Where" w={190}>
                  <select style={inp} value={v.stamp.where} onChange={e => set('stamp', { where: e.target.value })}>
                    <option value="end">At the end of the document</option>
                    <option value="every">On every page</option>
                  </select>
                </Fld>
                <Fld label="Position" w={120}>
                  <select style={inp} value={v.stamp.pos} onChange={e => set('stamp', { pos: e.target.value })}>
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </Fld>
              </div>
              <div style={row}>
                <Fld label="Size (mm)" w={100}>
                  <input
                    type="number"
                    min={15}
                    max={90}
                    style={inp}
                    value={v.stamp.size ?? 38}
                    onChange={e => set('stamp', { size: Number(e.target.value) })}
                  />
                </Fld>
                <Fld label="Turn (degrees)" w={110}>
                  <input
                    type="number"
                    min={-45}
                    max={45}
                    style={inp}
                    value={v.stamp.rotate ?? -8}
                    onChange={e => set('stamp', { rotate: Number(e.target.value) })}
                  />
                </Fld>
                <Fld label="Stamp strength" w={150}>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={Math.round((v.stamp.opacity ?? 0.9) * 100)}
                    onChange={e => set('stamp', { opacity: Number(e.target.value) / 100 })}
                  />
                </Fld>
              </div>
              <div style={row}>
                <Fld label="Text under the stamp (signature)">
                  <input
                    style={inp}
                    value={v.stamp.caption || ''}
                    onChange={e => set('stamp', { caption: e.target.value })}
                    placeholder="Authorized signature"
                  />
                </Fld>
                <Fld label="Signature font" w={210}>
                  <select
                    style={inp}
                    value={sigFont(v.stamp.font)}
                    onChange={e => set('stamp', { font: e.target.value })}
                  >
                    {SIG_FONTS.map(f => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </Fld>
                <Fld label="Signature strength" w={150}>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={Math.round((v.stamp.sigOpacity ?? 1) * 100)}
                    onChange={e => set('stamp', { sigOpacity: Number(e.target.value) / 100 })}
                  />
                </Fld>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div
                  style={{
                    flex: '1 1 220px',
                    minHeight: 44,
                    background: '#fff',
                    border: `1px solid ${C.border}`,
                    borderRadius: 6,
                    padding: '4px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    fontFamily: sigFontCss(v.stamp.font),
                    fontSize: 26,
                    color: '#1b2a4a',
                    opacity: v.stamp.sigOpacity ?? 1,
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {v.stamp.caption || 'Authorized signature'}
                </div>
                <Btn small variant="ghost" color={ACC} onClick={() => setAllFonts(x => !x)}>
                  {allFonts ? 'HIDE FONTS' : 'SEE ALL FONTS'}
                </Btn>
              </div>
              {allFonts && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 6 }}>
                  {SIG_FONTS.map(f => {
                    const on = sigFont(v.stamp.font) === f
                    return (
                      <button
                        key={f}
                        type="button"
                        onClick={() => set('stamp', { font: f })}
                        style={{
                          textAlign: 'start',
                          cursor: 'pointer',
                          background: '#fff',
                          border: `${on ? 2 : 1}px solid ${on ? ACC : C.border}`,
                          borderRadius: 6,
                          padding: '4px 8px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 0,
                          overflow: 'hidden',
                        }}
                      >
                        <span
                          style={{
                            fontFamily: sigFontCss(f),
                            fontSize: 22,
                            color: '#1b2a4a',
                            whiteSpace: 'nowrap',
                            lineHeight: 1.3,
                          }}
                        >
                          {v.stamp.caption || 'Authorized signature'}
                        </span>
                        <span style={{ fontFamily: mono, fontSize: 10, color: '#666' }}>{f}</span>
                      </button>
                    )
                  })}
                </div>
              )}
              {!v.stamp.image && (
                <div style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>
                  Upload a picture of the stamp (a PNG with a clear background looks best).
                </div>
              )}
            </Sec>
            <Sec title="WATERMARK" same={sameBox('watermark')} locked={!own('watermark')}>
              <div style={row}>
                <Fld label="Watermark" w={150}>
                  <select
                    style={inp}
                    value={v.watermark.kind}
                    onChange={e => set('watermark', { kind: e.target.value })}
                  >
                    <option value="none">None</option>
                    <option value="text">Text</option>
                    <option value="image">Picture</option>
                  </select>
                </Fld>
                {v.watermark.kind === 'text' && (
                  <Fld label="Text">
                    <input
                      style={inp}
                      value={v.watermark.text || ''}
                      onChange={e => set('watermark', { text: e.target.value })}
                    />
                  </Fld>
                )}
                {v.watermark.kind === 'text' && (
                  <Fld label="Color" w={90}>
                    <input
                      type="color"
                      style={{ ...inp, padding: 2, height: 32 }}
                      value={v.watermark.color || '#000000'}
                      onChange={e => set('watermark', { color: e.target.value })}
                    />
                  </Fld>
                )}
                {v.watermark.kind === 'image' && (
                  <Pic
                    label="Watermark picture"
                    value={v.watermark.image}
                    onChange={x => set('watermark', { image: x })}
                    onError={err}
                    disabled={!canEdit}
                  />
                )}
              </div>
              {v.watermark.kind !== 'none' && (
                <div style={row}>
                  <Fld label="Size" w={100}>
                    <input
                      type="number"
                      min={16}
                      max={200}
                      style={inp}
                      value={v.watermark.size ?? 72}
                      onChange={e => set('watermark', { size: Number(e.target.value) })}
                    />
                  </Fld>
                  <Fld label="Angle (degrees)" w={120}>
                    <input
                      type="number"
                      min={-90}
                      max={90}
                      style={inp}
                      value={v.watermark.angle ?? 35}
                      onChange={e => set('watermark', { angle: Number(e.target.value) })}
                    />
                  </Fld>
                  <Fld label="Strength" w={150}>
                    <input
                      type="range"
                      min={2}
                      max={60}
                      value={Math.round((v.watermark.opacity ?? 0.08) * 100)}
                      onChange={e => set('watermark', { opacity: Number(e.target.value) / 100 })}
                    />
                  </Fld>
                </div>
              )}
            </Sec>
            {got.updated_at && (
              <div style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>
                {'Last saved'}: {new Date(got.updated_at).toLocaleString()}
              </div>
            )}
          </fieldset>
          <div
            style={{
              flex: '1 1 520px',
              minWidth: 320,
              position: 'sticky',
              top: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ ...lab, color: ACC, fontSize: 12 }}>OUTPUT PREVIEW</span>
              <span style={{ fontFamily: exo, fontSize: 12, color: C.sec }}>
                {cur ? tlist.find(t => t.key === cur)?.label : 'Organization default (all documents)'} ·{' '}
                {PAPER_LABEL[v.paper] || v.paper} · {v.orient === 'landscape' ? 'Landscape' : 'Portrait'}
              </span>
              {dirty && <span style={{ fontFamily: exo, fontSize: 12, color: '#F59E0B' }}>Not saved yet</span>}
              <label
                style={{
                  marginInlineStart: 'auto',
                  display: 'flex',
                  gap: 6,
                  alignItems: 'center',
                  fontFamily: exo,
                  fontSize: 12,
                  color: C.sec,
                }}
              >
                <input type="checkbox" checked={actual} onChange={e => setActual(e.target.checked)} />
                Actual size (100%)
              </label>
            </div>
            <div
              ref={boxRef}
              style={{
                width: '100%',
                maxHeight: '82vh',
                overflow: 'auto',
                background: '#525659',
                borderRadius: 6,
                padding: 16,
                boxSizing: 'border-box',
              }}
            >
              <div style={{ width: pw * scale, margin: '0 auto' }}>
                <div style={{ fontFamily: mono, fontSize: 11, color: '#E5E7EB', textAlign: 'center', marginBottom: 6 }}>
                  {PAPER_LABEL[v.paper] || v.paper} · {Math.round(mmW * 10) / 10} × {Math.round(mmH * 10) / 10} mm
                </div>
                <div
                  style={{
                    width: pw * scale,
                    height: ph * scale,
                    overflow: 'hidden',
                    background: '#fff',
                    boxShadow: '0 4px 18px rgba(0,0,0,.45)',
                  }}
                >
                  <iframe
                    title="preview"
                    srcDoc={html}
                    sandbox="allow-same-origin"
                    style={{
                      width: pw,
                      height: ph,
                      border: 0,
                      transform: `scale(${scale})`,
                      transformOrigin: '0 0',
                      background: '#fff',
                      display: 'block',
                    }}
                  />
                </div>
              </div>
            </div>
            <div style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>
              All paper sizes are shown at the same scale, so you can compare them. Tick Actual size to see the page at
              100%.
            </div>
            <div style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>
              PRINT TEST PAGE opens this page for printing; choose "Save as PDF" to get a PDF.
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
