'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BYK_ICON_SVG, DEFAULT_TAB_TITLE } from '@/lib/siteTab'
import AssistantPanel from './AssistantPanel'
import { createClient } from '@/infra/supabase/client'
import LandingView, { EditApi } from '@/components/landing/LandingView'
import {
  DEFAULT_CONTENT,
  LandingContent,
  Link,
  SectionType,
  blankSection,
  normalize,
} from '@/components/landing/content'

const DRAFT_KEY = 'byk-landing-draft'
const same = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b)

const PRESETS: { name: string; theme: LandingContent['theme'] }[] = [
  { name: 'ByKonsol', theme: { bg: '#06080D', a1: '#38BDF8', a2: '#6366F1', a3: '#A855F7' } },
  { name: 'Harbour', theme: { bg: '#04101A', a1: '#2DD4BF', a2: '#0EA5E9', a3: '#6366F1' } },
  { name: 'Container yard', theme: { bg: '#0D0A07', a1: '#F59E0B', a2: '#F97316', a3: '#EF4444' } },
  { name: 'Customs green', theme: { bg: '#050C08', a1: '#4ADE80', a2: '#22C55E', a3: '#14B8A6' } },
]

const SECTION_TYPES: { type: SectionType; name: string; hint: string }[] = [
  { type: 'modules', name: 'Cards with bullet points', hint: 'Like the four flows' },
  { type: 'zones', name: 'Row of short codes', hint: 'Like the customs zones' },
  { type: 'features', name: 'Cards with icons', hint: 'Like the platform benefits' },
  { type: 'cta', name: 'Closing call to action', hint: 'Headline and two buttons' },
]

interface LinkEdit {
  get: (c: LandingContent) => Link
  put: (c: LandingContent, l: Link) => LandingContent
  x: number
  y: number
}

export default function WebsiteEditor({
  initial,
  publishedAt,
  publishedBy,
}: {
  initial: any
  publishedAt: string | null
  publishedBy: string | null
}) {
  const supabase = createClient()
  const published0 = useMemo(() => normalize(initial), [initial])
  const [published, setPublished] = useState<LandingContent>(published0)
  const [meta, setMeta] = useState({ at: publishedAt, by: publishedBy })
  const [c, setC] = useState<LandingContent>(published0)
  const [past, setPast] = useState<LandingContent[]>([])
  const [future, setFuture] = useState<LandingContent[]>([])
  const [view, setView] = useState<'desktop' | 'phone'>('desktop')
  const [panel, setPanel] = useState<null | 'style' | 'add' | 'assistant'>(null)
  const [link, setLink] = useState<LinkEdit | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null)
  const restored = useRef(false)
  const ready = useRef(false)

  // Always start from what is live now (fresh from the database, not a cached page),
  // and bring back a browser draft only if it was started from that same published version.
  useEffect(() => {
    let off = false
    ;(async () => {
      let live = published0,
        at = publishedAt
      try {
        const { data } = await supabase
          .from('site_content')
          .select('content, updated_at')
          .eq('key', 'landing')
          .maybeSingle()
        if (data) {
          live = normalize(data.content)
          at = data.updated_at
        }
      } catch {}
      if (off) return
      if (!same(live, published0) || at !== publishedAt) {
        setPublished(live)
        setMeta(m => ({ at, by: at === publishedAt ? m.by : null }))
        setC(live)
        setPast([])
        setFuture([])
      }
      try {
        const raw = localStorage.getItem(DRAFT_KEY)
        if (raw) {
          const d = JSON.parse(raw)
          if (d && d.base === (at ?? null) && d.c) {
            const dc = normalize(d.c)
            if (!same(dc, live)) {
              setC(dc)
              restored.current = true
              flash('Your unpublished changes from last time are back. Publish them or discard them.', true)
            }
          } else localStorage.removeItem(DRAFT_KEY)
        }
      } catch {}
      ready.current = true
    })()
    return () => {
      off = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load the draft once when the editor opens
  }, [])
  useEffect(() => {
    if (!ready.current) return
    try {
      if (same(c, published)) localStorage.removeItem(DRAFT_KEY)
      else localStorage.setItem(DRAFT_KEY, JSON.stringify({ base: meta.at ?? null, c }))
    } catch {}
  }, [c, published, meta.at])

  function flash(text: string, ok = true) {
    setNote({ text, ok })
    window.setTimeout(() => setNote(n => (n?.text === text ? null : n)), 5000)
  }

  const set = useCallback((fn: (x: LandingContent) => LandingContent) => {
    setC(cur => {
      const next = fn(cur)
      if (same(next, cur)) return cur
      setPast(p => [...p.slice(-99), cur])
      setFuture([])
      return next
    })
  }, [])
  const undo = () => {
    if (!past.length) return
    setFuture(f => [c, ...f])
    setC(past[past.length - 1])
    setPast(p => p.slice(0, -1))
  }
  const redo = () => {
    if (!future.length) return
    setPast(p => [...p, c])
    setC(future[0])
    setFuture(f => f.slice(1))
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      }
      if (e.key === 'Escape') {
        setPanel(null)
        setLink(null)
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })

  const edit: EditApi = useMemo(
    () => ({
      set,
      editLink: (get, put, r) => {
        setPanel(null)
        setLink({ get, put, x: Math.min(r.left, window.innerWidth - 360), y: r.bottom + 8 })
      },
    }),
    [set],
  )

  const dirty = !same(c, published)

  async function publish() {
    setBusy(true)
    try {
      const { data: cur } = await supabase.from('site_content').select('updated_at').eq('key', 'landing').maybeSingle()
      const liveAt = cur?.updated_at ?? null
      if (
        liveAt &&
        liveAt !== meta.at &&
        !window.confirm(
          'The website was published again (from another tab or device) after you opened this editor. Publishing now replaces that version with what you see here. Continue?',
        )
      ) {
        setBusy(false)
        return
      }
    } catch {}
    const { data, error } = await supabase.rpc('fn_publish_site', { p_key: 'landing', p_content: c })
    setBusy(false)
    if (error) {
      flash(`Not published: ${error.message}`, false)
      return
    }
    setPublished(c)
    setMeta({ at: String(data), by: 'you' })
    try {
      localStorage.removeItem(DRAFT_KEY)
    } catch {}
    flash('Published. The website shows these changes now.')
  }
  function discard() {
    if (!window.confirm('Throw away all changes since the last publish?')) return
    setPast(p => [...p, c])
    setFuture([])
    setC(published)
  }
  function resetToOriginal() {
    if (
      !window.confirm(
        'Replace the whole page with the original ByKONSOL design? You can still undo, and nothing changes on the website until you publish.',
      )
    )
      return
    set(() => DEFAULT_CONTENT)
    setPanel(null)
  }

  const when = meta.at ? new Date(meta.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null

  return (
    <div className="we">
      <style dangerouslySetInnerHTML={{ __html: EDITOR_CSS }} />
      <div className="we-bar" role="toolbar" aria-label="Website editor">
        <div className="we-title">
          <strong>Website home page</strong>
          <span>
            {dirty
              ? 'Unpublished changes'
              : when
                ? `Published ${when}${meta.by ? ` by ${meta.by}` : ''}`
                : 'Showing the original design'}
          </span>
        </div>
        <div className="we-seg" role="group" aria-label="Preview width">
          <button type="button" aria-pressed={view === 'desktop'} onClick={() => setView('desktop')}>
            Desktop
          </button>
          <button type="button" aria-pressed={view === 'phone'} onClick={() => setView('phone')}>
            Phone
          </button>
        </div>
        <div className="we-group">
          <button type="button" onClick={undo} disabled={!past.length} title="Undo (Ctrl+Z)">
            Undo
          </button>
          <button type="button" onClick={redo} disabled={!future.length} title="Redo (Ctrl+Shift+Z)">
            Redo
          </button>
        </div>
        <div className="we-group">
          <button
            type="button"
            aria-expanded={panel === 'style'}
            onClick={() => {
              setLink(null)
              setPanel(panel === 'style' ? null : 'style')
            }}
          >
            Style
          </button>
          <button
            type="button"
            aria-expanded={panel === 'add'}
            onClick={() => {
              setLink(null)
              setPanel(panel === 'add' ? null : 'add')
            }}
          >
            Add section
          </button>
          <button
            type="button"
            aria-expanded={panel === 'assistant'}
            onClick={() => {
              setLink(null)
              setPanel(panel === 'assistant' ? null : 'assistant')
            }}
          >
            Assistant
          </button>
        </div>
        <div className="we-spacer" />
        <a className="we-link" href="/" target="_blank" rel="noopener noreferrer">
          View website
        </a>
        <button type="button" className="we-quiet" onClick={discard} disabled={!dirty}>
          Discard
        </button>
        <button type="button" className="we-primary" onClick={publish} disabled={!dirty || busy}>
          {busy ? 'Publishing…' : 'Publish'}
        </button>
      </div>

      {note && (
        <div className={`we-note ${note.ok ? '' : 'bad'}`} role="status">
          {note.text}
        </div>
      )}

      {panel === 'style' && (
        <div className="we-panel" role="dialog" aria-label="Style and settings">
          <h3>Colours</h3>
          <div className="we-presets">
            {PRESETS.map(p => (
              <button
                key={p.name}
                type="button"
                className={same(p.theme, c.theme) ? 'on' : ''}
                onClick={() => set(x => ({ ...x, theme: p.theme }))}
              >
                <span className="we-chips" style={{ background: p.theme.bg }}>
                  {[p.theme.a1, p.theme.a2, p.theme.a3].map(col => (
                    <i key={col} style={{ background: col }} />
                  ))}
                </span>
                {p.name}
              </button>
            ))}
          </div>
          <div className="we-colors">
            {(
              [
                ['bg', 'Background'],
                ['a1', 'Main accent'],
                ['a2', 'Second accent'],
                ['a3', 'Third accent'],
              ] as const
            ).map(([k, label]) => (
              <label key={k}>
                <input
                  type="color"
                  value={c.theme[k]}
                  onChange={e => {
                    const v = e.target.value
                    set(x => ({ ...x, theme: { ...x.theme, [k]: v } }))
                  }}
                />
                {label}
              </label>
            ))}
          </div>
          <h3>Contact</h3>
          <label className="we-field">
            Email that receives demo requests
            <input
              type="email"
              value={c.contact.email}
              onChange={e => {
                const v = e.target.value
                set(x => ({ ...x, contact: { email: v } }))
              }}
            />
          </label>
          <h3>Browser tab</h3>
          <p className="we-hint">
            What every page of the portal and the website shows in the browser tab. Changes go live when you press
            Publish.
          </p>
          <div className="we-tabprev" aria-label="Tab preview">
            <img
              src={c.tab.icon || `data:image/svg+xml;utf8,${encodeURIComponent(BYK_ICON_SVG)}`}
              alt=""
              width={16}
              height={16}
            />
            <span>{c.tab.title.trim() || DEFAULT_TAB_TITLE}</span>
          </div>
          <label className="we-field">
            Tab title
            <input
              type="text"
              maxLength={40}
              value={c.tab.title}
              placeholder={DEFAULT_TAB_TITLE}
              onChange={e => {
                const v = e.target.value
                set(x => ({ ...x, tab: { ...x.tab, title: v } }))
              }}
            />
          </label>
          <div className="we-iconrow">
            <label className="we-upload">
              Upload tab icon
              <input
                type="file"
                accept="image/png,image/svg+xml,image/x-icon,image/vnd.microsoft.icon,image/jpeg,image/webp"
                onChange={e => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (!f) return
                  if (f.size > 100 * 1024) {
                    flash('The icon must be 100 KB or smaller. A square PNG or SVG of 64 × 64 px works best.', false)
                    return
                  }
                  const r = new FileReader()
                  r.onload = () => {
                    const v = String(r.result || '')
                    set(x => ({ ...x, tab: { ...x.tab, icon: v } }))
                  }
                  r.readAsDataURL(f)
                }}
              />
            </label>
            <button
              type="button"
              className="we-quiet"
              disabled={!c.tab.icon}
              onClick={() => set(x => ({ ...x, tab: { ...x.tab, icon: '' } }))}
            >
              Use the ByK mark
            </button>
          </div>
          <h3>Start over</h3>
          <button type="button" className="we-quiet" onClick={resetToOriginal}>
            Restore the original design
          </button>
        </div>
      )}

      {panel === 'assistant' && <AssistantPanel flash={flash} />}

      {panel === 'add' && (
        <div className="we-panel" role="dialog" aria-label="Add a section">
          <h3>Add a section to the end of the page</h3>
          <div className="we-types">
            {SECTION_TYPES.map(t => (
              <button
                key={t.type}
                type="button"
                onClick={() => {
                  const s = blankSection(t.type)
                  set(x => {
                    const at = x.sections.findIndex(q => q.type === 'cta')
                    const secs = [...x.sections]
                    if (t.type !== 'cta' && at >= 0) secs.splice(at, 0, s)
                    else secs.push(s)
                    return { ...x, sections: secs }
                  })
                  setPanel(null)
                  setTimeout(
                    () => document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
                    50,
                  )
                }}
              >
                <strong>{t.name}</strong>
                <span>{t.hint}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {link && (
        <LinkEditor
          key={`${link.x}-${link.y}`}
          at={link}
          c={c}
          onClose={() => setLink(null)}
          onSave={l => {
            set(x => link.put(x, l))
            setLink(null)
          }}
        />
      )}

      <p className="we-help">
        Click any text to change it. Hover a card or section for its tools. Click a button to change its words or where
        it goes. Nothing changes on the website until you press Publish.
      </p>

      <div className={`we-stage ${view}`}>
        <div className="we-frame">
          <LandingView c={c} edit={edit} />
        </div>
      </div>
    </div>
  )
}

function LinkEditor({
  at,
  c,
  onClose,
  onSave,
}: {
  at: LinkEdit
  c: LandingContent
  onClose: () => void
  onSave: (l: Link) => void
}) {
  const cur = at.get(c)
  const demo = `mailto:${c.contact.email}?subject=ByKONSOL%20demo%20request`
  const sections = c.sections.filter(s => s.show)
  const kindOf = (h: string) =>
    h === '/login' ? 'login' : h.startsWith('mailto:') ? 'email' : h.startsWith('#') ? 'section' : 'web'
  const [label, setLabel] = useState(cur.label)
  const [kind, setKind] = useState(kindOf(cur.href))
  const [section, setSection] = useState(cur.href.startsWith('#') ? cur.href.slice(1) : sections[0]?.id || '')
  const [web, setWeb] = useState(kindOf(cur.href) === 'web' ? cur.href : 'https://')
  const first = useRef<HTMLInputElement>(null)
  useEffect(() => {
    first.current?.focus()
    first.current?.select()
  }, [])
  const href = kind === 'login' ? '/login' : kind === 'email' ? demo : kind === 'section' ? `#${section}` : web.trim()
  const ok = label.trim() && (kind !== 'web' || /^(https?:\/\/|\/)\S+/.test(web.trim()))
  return (
    <div className="we-pop" role="dialog" aria-label="Edit button" style={{ left: Math.max(8, at.x), top: at.y }}>
      <label className="we-field">
        Button text
        <input
          ref={first}
          value={label}
          onChange={e => setLabel(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && ok) onSave({ label: label.trim(), href })
          }}
        />
      </label>
      <fieldset>
        <legend>When clicked, go to</legend>
        <label>
          <input type="radio" name="dest" checked={kind === 'login'} onChange={() => setKind('login')} /> The sign-in
          page
        </label>
        <label>
          <input type="radio" name="dest" checked={kind === 'email'} onChange={() => setKind('email')} /> A demo-request
          email to {c.contact.email}
        </label>
        <label>
          <input type="radio" name="dest" checked={kind === 'section'} onChange={() => setKind('section')} /> A section
          of this page
        </label>
        {kind === 'section' && (
          <select aria-label="Section" value={section} onChange={e => setSection(e.target.value)}>
            {sections.map(s => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        )}
        <label>
          <input type="radio" name="dest" checked={kind === 'web'} onChange={() => setKind('web')} /> Another web page
        </label>
        {kind === 'web' && (
          <input aria-label="Web address" value={web} onChange={e => setWeb(e.target.value)} placeholder="https://…" />
        )}
      </fieldset>
      <div className="we-pop-actions">
        <button type="button" className="we-quiet" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="we-primary"
          disabled={!ok}
          onClick={() => onSave({ label: label.trim(), href })}
        >
          Apply
        </button>
      </div>
    </div>
  )
}

const EDITOR_CSS = `
.we { display: flex; flex-direction: column; min-height: 100%; font-family: 'Poppins', sans-serif; color: var(--byk-text); }
.we-bar { position: sticky; top: 0; z-index: 40; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 10px 16px; background: var(--byk-surface); border-bottom: 1px solid var(--byk-border); }
.we-title { display: flex; flex-direction: column; margin-right: 8px; min-width: 150px; }
.we-title strong { font-size: 15px; }
.we-title span { font-size: 12px; color: var(--byk-sub); }
.we-bar button, .we-link { font-family: inherit; font-size: 13px; font-weight: 600; min-height: 36px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--byk-muted); background: transparent; color: var(--byk-text); cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; }
.we-bar button:disabled { opacity: .4; cursor: default; }
.we-bar button:hover:not(:disabled), .we-link:hover { border-color: #38BDF8; }
.we-group { display: flex; gap: 6px; }
.we-seg { display: flex; border: 1px solid var(--byk-muted); border-radius: 8px; overflow: hidden; }
.we-seg button { border: 0 !important; border-radius: 0 !important; }
.we-seg button[aria-pressed="true"] { background: var(--byk-text); color: var(--byk-bg); }
.we-spacer { flex: 1; }
.we .we-primary { background: #38BDF8; border-color: #38BDF8; color: #06080D; }
.we .we-primary:disabled { background: transparent; color: var(--byk-sub); border-color: var(--byk-muted); }
.we .we-quiet { border-color: transparent; }
.we-note { margin: 10px 16px 0; padding: 10px 14px; border-radius: 8px; background: rgba(34,197,94,.12); border: 1px solid rgba(34,197,94,.4); font-size: 14px; }
.we-note.bad { background: rgba(239,68,68,.12); border-color: rgba(239,68,68,.45); }
.we-help { margin: 12px 16px 0; font-size: 13px; color: var(--byk-sub); max-width: 78ch; }
.we-panel { position: sticky; top: 58px; z-index: 39; margin: 0 16px; padding: 16px 18px; background: var(--byk-surface); border: 1px solid var(--byk-border); border-top: 0; border-radius: 0 0 10px 10px; box-shadow: 0 16px 30px rgba(0,0,0,.25); display: flex; flex-direction: column; gap: 12px; max-width: 640px; }
.we-panel h3 { margin: 6px 0 0; font-size: 13px; font-weight: 700; color: var(--byk-sub); }
.we-presets { display: flex; flex-wrap: wrap; gap: 8px; }
.we-presets button { display: flex; align-items: center; gap: 8px; border: 1px solid var(--byk-muted); background: transparent; color: var(--byk-text); border-radius: 8px; padding: 6px 10px 6px 6px; cursor: pointer; font-family: inherit; font-size: 13px; min-height: 40px; }
.we-presets button.on { border-color: #38BDF8; box-shadow: 0 0 0 1px #38BDF8; }
.we-chips { display: flex; gap: 3px; padding: 5px; border-radius: 6px; }
.we-chips i { width: 12px; height: 12px; border-radius: 50%; display: block; }
.we-colors { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 8px; }
.we-colors label { display: flex; align-items: center; gap: 10px; font-size: 14px; }
.we-colors input { width: 40px; height: 32px; border: 1px solid var(--byk-muted); border-radius: 6px; background: transparent; padding: 2px; cursor: pointer; }
.we-field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--byk-sub); }
.we-check { display: flex; align-items: center; gap: 8px; font-size: 14px; color: var(--byk-text); margin-bottom: 10px; }
.we-field textarea { font-family: inherit; font-size: 14px; padding: 9px 10px; border-radius: 8px; border: 1px solid var(--byk-muted); background: var(--byk-bg); color: var(--byk-text); resize: vertical; }
.we-assist .we-field { margin-bottom: 10px; }
.we-logs { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; max-height: 420px; overflow-y: auto; }
.we-log { border: 1px solid var(--byk-muted); border-radius: 8px; padding: 10px 12px; }
.we-log.suspicious { border-color: #EF4444; }
.we-log.done { opacity: .6; }
.we-log-meta { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; color: var(--byk-sub); }
.we-log-q { margin: 6px 0 2px; font-size: 14px; color: var(--byk-text); white-space: pre-wrap; overflow-wrap: anywhere; }
.we-log-r, .we-log-a { margin: 2px 0; font-size: 13px; color: var(--byk-sub); white-space: pre-wrap; }
.we-hint { margin: 0 0 8px; font-size: 13px; color: var(--byk-sub); line-height: 1.5; }
.we-tabprev { display: inline-flex; align-items: center; gap: 8px; max-width: 260px; padding: 7px 14px; margin-bottom: 10px; border-radius: 8px 8px 0 0; background: var(--byk-bg); border: 1px solid var(--byk-muted); border-bottom: none; font-size: 13px; color: var(--byk-text); }
.we-tabprev img { width: 16px; height: 16px; flex-shrink: 0; }
.we-tabprev span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.we-iconrow { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 10px; }
.we-upload { position: relative; display: inline-flex; align-items: center; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--byk-muted); font-size: 13px; color: var(--byk-text); cursor: pointer; }
.we-upload input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.we-upload:focus-within { outline: 2px solid var(--byk-text); outline-offset: 2px; }
.we-field input, .we-pop select, .we-pop fieldset > input { font-family: inherit; font-size: 15px; padding: 9px 10px; border-radius: 8px; border: 1px solid var(--byk-muted); background: var(--byk-bg); color: var(--byk-text); }
.we-types { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 8px; }
.we-types button { text-align: left; display: flex; flex-direction: column; gap: 2px; padding: 12px; border-radius: 8px; border: 1px solid var(--byk-muted); background: transparent; color: var(--byk-text); cursor: pointer; font-family: inherit; }
.we-types button:hover { border-color: #38BDF8; }
.we-types strong { font-size: 14px; }
.we-types span { font-size: 12px; color: var(--byk-sub); }
.we-pop { position: fixed; z-index: 90; width: 340px; max-width: calc(100vw - 16px); background: var(--byk-surface); color: var(--byk-text); border: 1px solid var(--byk-muted); border-radius: 12px; box-shadow: 0 20px 40px rgba(0,0,0,.4); padding: 16px; display: flex; flex-direction: column; gap: 14px; font-family: 'Poppins', sans-serif; }
.we-pop fieldset { border: 0; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; font-size: 14px; }
.we-pop legend { font-size: 13px; color: var(--byk-sub); margin-bottom: 6px; }
.we-pop fieldset label { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.we-pop-actions { display: flex; justify-content: flex-end; gap: 8px; }
.we-pop-actions button { font-family: inherit; font-size: 13px; font-weight: 600; min-height: 36px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--byk-muted); background: transparent; color: var(--byk-text); cursor: pointer; }
.we-pop-actions .we-primary:disabled { opacity: .5; }
.we-stage { padding: 16px; flex: 1; }
.we-frame { border: 1px solid var(--byk-border); border-radius: 10px; overflow: hidden; margin: 0 auto; background: #06080D; }
.we-stage.phone .we-frame { width: 390px; max-width: 100%; border-radius: 28px; border: 10px solid #1E293B; }
.we :focus-visible { outline: 2px solid #38BDF8; outline-offset: 2px; }
@media (max-width: 768px) { .we-stage { padding: 8px; } .we-panel { margin: 0 8px; } .we-types, .we-colors { grid-template-columns: minmax(0,1fr); } }
`
