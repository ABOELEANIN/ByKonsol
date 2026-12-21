'use client'
/**
 * TableKit — gives every table in the portal:
 *  - column moving (drag a column header onto another, or use ↑ ↓ in the column chooser)
 *  - column resizing (drag the right edge of a column header)
 *  - a column chooser (the "⚙ COLUMNS" button shown on the table's top-right corner when the pointer is over it)
 *
 * It never adds, removes or moves elements that React renders. It only tags each table with a data attribute,
 * listens to pointer events on header cells, and writes one stylesheet (hide / width / order by column position).
 * A table keeps its normal layout until someone moves or resizes a column; then its rows switch to fixed-width
 * flex rows so the chosen order and widths apply to every row.
 *
 * Choices are saved to each person's account (and cached in this browser), by page and by the table's column names,
 * so they follow the person to any device. A table nobody has changed shows its default layout, which the
 * Portal Super Admin sets for every company; he can also reset everyone's saved layouts to the defaults.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { createClient } from '@/infra/supabase/client'
import { cssNum } from '@/shared/lib/cssSafe'

type Pref = { order?: string[]; hidden?: string[]; widths?: Record<string, number> }
type Meta = { h: string; labels: string[] }

const STORE = 'byk.tables.v1'
const EDGE = 7
const DEFAULT_W = 140
const MIN_W = 48

function loadPrefs(): Record<string, Pref> {
  try {
    return JSON.parse(localStorage.getItem(STORE) || '{}') || {}
  } catch {
    return {}
  }
}
function savePrefs(p: Record<string, Pref>) {
  try {
    localStorage.setItem(STORE, JSON.stringify(p))
  } catch {
    /* storage unavailable: choices last for this visit */
  }
}
function hash(s: string) {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return 't' + (h >>> 0).toString(36)
}
function cleanLabel(t: string) {
  return t
    .replace(/[▲▼↑↓⇅🔑]/g, '')
    .replace(/\s*\(\d[\d,]*\)\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}
function headerCells(t: HTMLTableElement): HTMLTableCellElement[] | null {
  const head = t.tHead
  if (!head || head.rows.length !== 1) return null
  const cells = Array.from(head.rows[0].cells)
  if (cells.length < 2 || cells.some(c => c.colSpan > 1)) return null
  return cells
}
function labelsOf(cells: HTMLTableCellElement[]) {
  const seen: Record<string, number> = {}
  return cells.map((c, i) => {
    let l = cleanLabel(c.textContent || '') || `COLUMN ${i + 1}`
    if (seen[l]) l = `${l} (${++seen[l]})`
    else seen[l] = 1
    return l
  })
}
function effectiveOrder(labels: string[], p?: Pref) {
  const saved = (p?.order || []).filter(l => labels.includes(l))
  return [...saved, ...labels.filter(l => !saved.includes(l))]
}
function isFlex(p?: Pref) {
  return !!p && (!!p.order?.length || (!!p.widths && Object.keys(p.widths).length > 0))
}

export default function TableKit({ isSuperAdmin = false }: { isSuperAdmin?: boolean }) {
  const path = usePathname() || ''
  const supabase = useMemo(() => createClient(), [])
  // own: this person's saved layouts; defaults: the Portal Super Admin's defaults for everyone
  const [own, setOwn] = useState<Record<string, Pref>>({})
  const [defaults, setDefaults] = useState<Record<string, Pref>>({})
  const prefs = useMemo(() => ({ ...defaults, ...own }), [defaults, own])
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs
  const uidRef = useRef<string | null>(null)
  const pending = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const [note, setNote] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)
  const [metas, setMetas] = useState<Meta[]>([])
  const metaRef = useRef<Map<string, Meta>>(new Map())
  const [active, setActive] = useState<{ h: string; top: number; right: number } | null>(null)
  const [open, setOpen] = useState(false)
  const openRef = useRef(open)
  openRef.current = open
  const bound = useRef(new WeakSet<Element>())
  const lastTable = useRef<HTMLTableElement | null>(null)

  // Load: this browser's copy first (instant), then the account's saved layouts and the defaults.
  useEffect(() => {
    const cached = loadPrefs()
    setOwn(cached)
    let gone = false
    ;(async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (gone || !user) return
      uidRef.current = user.id
      const [mine, defs] = await Promise.all([
        supabase.from('ui_table_layouts').select('table_key,pref'),
        supabase.from('ui_table_layout_defaults').select('table_key,pref'),
      ])
      if (gone) return
      if (!defs.error)
        setDefaults(Object.fromEntries((defs.data || []).map(r => [r.table_key, (r.pref || {}) as Pref])))
      if (mine.error) return
      const saved: Record<string, Pref> = Object.fromEntries(
        (mine.data || []).map(r => [r.table_key, (r.pref || {}) as Pref]),
      )
      // First visit after this change: move the layouts kept in this browser to the account.
      const toMove = Object.entries(cached).filter(([k]) => !(k in saved))
      if (toMove.length) {
        await supabase
          .from('ui_table_layouts')
          .upsert(
            toMove.map(([k, p]) => ({ user_id: user.id, table_key: k, pref: p, updated_at: new Date().toISOString() })),
          )
        toMove.forEach(([k, p]) => {
          saved[k] = p
        })
      }
      if (gone) return
      setOwn(saved)
      savePrefs(saved)
    })()
    return () => {
      gone = true
    }
  }, [supabase])

  const persist = useCallback(
    (h: string, p: Pref | null) => {
      const t = pending.current.get(h)
      if (t) clearTimeout(t)
      pending.current.set(
        h,
        setTimeout(async () => {
          pending.current.delete(h)
          const uid = uidRef.current
          if (!uid) return
          if (p === null) await supabase.from('ui_table_layouts').delete().eq('table_key', h)
          else
            await supabase
              .from('ui_table_layouts')
              .upsert({ user_id: uid, table_key: h, pref: p, updated_at: new Date().toISOString() })
        }, 600),
      )
    },
    [supabase],
  )

  const update = useCallback(
    (h: string, fn: (p: Pref) => Pref) => {
      setOwn(prev => {
        const base = prev[h] || prefsRef.current[h] || {}
        const next = { ...prev, [h]: fn(base) }
        savePrefs(next)
        persist(h, next[h])
        return next
      })
    },
    [persist],
  )

  // Back to the default layout (or the plain table when there is none)
  const resetOne = useCallback(
    (h: string) => {
      setOwn(prev => {
        const next = { ...prev }
        delete next[h]
        savePrefs(next)
        persist(h, null)
        return next
      })
    },
    [persist],
  )

  const flash = (t: string) => {
    setNote(t)
    setTimeout(() => setNote(''), 3500)
  }

  const setDefault = async (h: string, p: Pref | null) => {
    const { error } = await supabase.rpc('fn_layout_set_default', { p_table_key: h, p_pref: p || {} })
    if (error) {
      flash(error.message)
      return
    }
    setDefaults(d => {
      const n = { ...d }
      if (p && Object.keys(p).length) n[h] = p
      else delete n[h]
      return n
    })
    flash(p ? 'Default saved for every company' : 'Default cleared')
  }

  const resetEveryone = async () => {
    const { data, error } = await supabase.rpc('fn_layouts_reset_all')
    setConfirmReset(false)
    if (error) {
      flash(error.message)
      return
    }
    pending.current.forEach(t => clearTimeout(t))
    pending.current.clear()
    setOwn({})
    savePrefs({})
    flash(`Reset done: ${data ?? 0} saved layout(s) removed. Everyone now sees the defaults.`)
  }

  // Before a table switches to fixed widths, record the width each visible column has now so nothing jumps.
  const snapshot = useCallback((t: HTMLTableElement, h: string, labels: string[]): Record<string, number> => {
    const p = prefsRef.current[h]
    const w: Record<string, number> = { ...(p?.widths || {}) }
    const cells = headerCells(t) || []
    cells.forEach((c, i) => {
      if (w[labels[i]]) return
      const px = Math.round(c.getBoundingClientRect().width)
      w[labels[i]] = px > 0 ? Math.max(px, MIN_W) : DEFAULT_W
    })
    return w
  }, [])

  // Find the portal's tables, tag them and wire their header cells.
  useEffect(() => {
    const root = document.querySelector('.byk-main')
    if (!root) return
    const norm = path
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
      .replace(/\/\d+(?=\/|$)/g, '/:n')
    let timer: ReturnType<typeof setTimeout> | null = null

    const bindHeader = (t: HTMLTableElement) => {
      const cells = headerCells(t)
      if (!cells) return
      cells.forEach(th => {
        if (bound.current.has(th)) return
        bound.current.add(th)
        th.setAttribute('draggable', 'true')
        const nearEdge = (x: number) => {
          const r = th.getBoundingClientRect()
          return r.right - x <= EDGE && r.right - x >= -2
        }

        th.addEventListener('pointermove', e => {
          if (nearEdge(e.clientX)) th.setAttribute('data-tk-edge', '')
          else th.removeAttribute('data-tk-edge')
        })
        th.addEventListener('pointerleave', () => th.removeAttribute('data-tk-edge'))

        th.addEventListener('pointerdown', e => {
          if (!nearEdge(e.clientX)) return
          const table = th.closest('table') as HTMLTableElement | null
          const h = table?.getAttribute('data-tk')
          const meta = h ? metaRef.current.get(h) : undefined
          if (!table || !h || !meta) return
          e.preventDefault()
          e.stopPropagation()
          const idx = (headerCells(table) || []).indexOf(th)
          const label = meta.labels[idx]
          const base = snapshot(table, h, meta.labels)
          const startX = e.clientX
          const startW = base[label] || DEFAULT_W
          update(h, p => ({ ...p, widths: base }))
          document.body.style.cursor = 'col-resize'
          document.body.style.userSelect = 'none'
          const move = (ev: PointerEvent) => {
            const w = Math.max(MIN_W, Math.round(startW + ev.clientX - startX))
            update(h, p => ({ ...p, widths: { ...(p.widths || {}), [label]: w } }))
          }
          const stopClick = (ev: MouseEvent) => {
            ev.stopPropagation()
            ev.preventDefault()
          }
          const up = () => {
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
            document.body.style.cursor = ''
            document.body.style.userSelect = ''
            // the click that ends a resize must not sort the column
            window.addEventListener('click', stopClick, { capture: true, once: true })
            setTimeout(() => window.removeEventListener('click', stopClick, { capture: true }), 0)
          }
          window.addEventListener('pointermove', move)
          window.addEventListener('pointerup', up)
        })

        th.addEventListener('dragstart', e => {
          if (th.hasAttribute('data-tk-edge')) {
            e.preventDefault()
            return
          }
          const table = th.closest('table') as HTMLTableElement | null
          const h = table?.getAttribute('data-tk')
          const meta = h ? metaRef.current.get(h) : undefined
          if (!table || !h || !meta || !e.dataTransfer) return
          const idx = (headerCells(table) || []).indexOf(th)
          e.dataTransfer.effectAllowed = 'move'
          e.dataTransfer.setData('text/x-byk-col', JSON.stringify({ h, label: meta.labels[idx] }))
          th.setAttribute('data-tk-dragging', '')
        })
        th.addEventListener('dragend', () => th.removeAttribute('data-tk-dragging'))
        th.addEventListener('dragover', e => {
          if (!e.dataTransfer?.types.includes('text/x-byk-col')) return
          e.preventDefault()
          const r = th.getBoundingClientRect()
          th.setAttribute('data-tk-drop', e.clientX < r.left + r.width / 2 ? 'l' : 'r')
        })
        th.addEventListener('dragleave', () => th.removeAttribute('data-tk-drop'))
        th.addEventListener('drop', e => {
          const side = th.getAttribute('data-tk-drop')
          th.removeAttribute('data-tk-drop')
          const raw = e.dataTransfer?.getData('text/x-byk-col')
          if (!raw) return
          e.preventDefault()
          const table = th.closest('table') as HTMLTableElement | null
          const h = table?.getAttribute('data-tk')
          const meta = h ? metaRef.current.get(h) : undefined
          let from: { h: string; label: string }
          try {
            from = JSON.parse(raw)
          } catch {
            return
          }
          if (!table || !h || !meta || from.h !== h) return
          const target = meta.labels[(headerCells(table) || []).indexOf(th)]
          if (!target || target === from.label) return
          const widths = snapshot(table, h, meta.labels)
          update(h, p => {
            const order = effectiveOrder(meta.labels, p).filter(l => l !== from.label)
            const at = order.indexOf(target) + (side === 'r' ? 1 : 0)
            order.splice(at, 0, from.label)
            return { ...p, order, widths: { ...widths, ...(p.widths || {}) } }
          })
        })
      })
    }

    const scan = () => {
      const found: Meta[] = []
      const counts: Record<string, number> = {}
      root.querySelectorAll('table').forEach(el => {
        const t = el as HTMLTableElement
        const cells = headerCells(t)
        if (!cells) {
          t.removeAttribute('data-tk')
          return
        }
        const labels = labelsOf(cells)
        const base = norm + '|' + labels.join('¦')
        counts[base] = (counts[base] || 0) + 1
        const h = hash(base + (counts[base] > 1 ? '#' + counts[base] : ''))
        if (t.getAttribute('data-tk') !== h) t.setAttribute('data-tk', h)
        found.push({ h, labels })
        bindHeader(t)
      })
      const map = new Map(found.map(m => [m.h, m]))
      const prev = metaRef.current
      const same = prev.size === map.size && found.every(m => prev.get(m.h)?.labels.join('¦') === m.labels.join('¦'))
      metaRef.current = map
      if (!same) setMetas(found)
    }
    const schedule = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(scan, 120)
    }
    scan()
    const mo = new MutationObserver(schedule)
    mo.observe(root, { childList: true, subtree: true })

    // Show the chooser button on the table under the pointer.
    const onMove = (e: PointerEvent) => {
      if (openRef.current) return
      const el = e.target as Element | null
      if (el?.closest?.('[data-tk-ui]')) return
      const t = el?.closest?.('table[data-tk]') as HTMLTableElement | null
      if (!t) {
        const last = lastTable.current
        if (last) {
          const r = last.getBoundingClientRect()
          const out =
            e.clientX < r.left - 30 || e.clientX > r.right + 30 || e.clientY < r.top - 40 || e.clientY > r.bottom + 30
          if (out || !last.isConnected) {
            lastTable.current = null
            setActive(null)
          }
        }
        return
      }
      lastTable.current = t
      const r = t.getBoundingClientRect()
      const box = (t.parentElement || t).getBoundingClientRect()
      setActive(a => {
        const next = {
          h: t.getAttribute('data-tk') || '',
          top: Math.max(r.top, box.top, 0),
          right: Math.min(r.right, box.right, window.innerWidth),
        }
        return a && a.h === next.h && a.top === next.top && a.right === next.right ? a : next
      })
    }
    const onScroll = () => {
      if (!openRef.current) setActive(null)
    }
    const onDown = (e: PointerEvent) => {
      if (openRef.current && !(e.target as Element | null)?.closest?.('[data-tk-ui]')) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('pointermove', onMove)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      mo.disconnect()
      if (timer) clearTimeout(timer)
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [path, snapshot, update])

  useEffect(() => {
    setActive(null)
    setOpen(false)
  }, [path])

  const css = useMemo(() => {
    let s = `table[data-tk] > thead > tr > th[data-tk-edge]{cursor:col-resize!important}
table[data-tk] > thead > tr > th[data-tk-dragging]{opacity:.45}
table[data-tk] > thead > tr > th[data-tk-drop="l"]{box-shadow:inset 3px 0 0 #38BDF8}
table[data-tk] > thead > tr > th[data-tk-drop="r"]{box-shadow:inset -3px 0 0 #38BDF8}
`
    for (const m of metas) {
      const p = prefs[m.h]
      if (!p) continue
      const sel = `table[data-tk="${m.h}"]`
      const hidden = new Set(p.hidden || [])
      m.labels.forEach((l, i) => {
        if (hidden.has(l)) s += `${sel} > * > tr > :nth-child(${i + 1}){display:none!important}\n`
      })
      if (!isFlex(p)) continue
      const order = effectiveOrder(m.labels, p)
      const total = m.labels
        .filter(l => !hidden.has(l))
        .reduce((a, l) => a + (cssNum(p.widths?.[l], 0) || DEFAULT_W), 0)
      s += `${sel}{display:block!important;width:${total}px!important;min-width:0!important;max-width:none!important;table-layout:fixed}
${sel} > thead, ${sel} > tbody, ${sel} > tfoot{display:block}
${sel} > * > tr{display:flex!important;width:${total}px}
${sel} > * > tr > *{flex:0 0 auto;box-sizing:border-box;overflow:hidden;text-overflow:ellipsis;min-width:0}
`
      m.labels.forEach((l, i) => {
        s += `${sel} > * > tr > :nth-child(${i + 1}){width:${cssNum(p.widths?.[l], 0) || DEFAULT_W}px;order:${order.indexOf(l)}}\n`
      })
      s += `${sel} > * > tr > [colspan]:not([colspan="1"]){flex:1 1 auto!important;width:auto!important;order:0!important;display:block!important}\n`
    }
    return s
  }, [metas, prefs])

  const meta = active ? metas.find(m => m.h === active.h) : undefined
  const pref = meta ? prefs[meta.h] : undefined
  const order = meta ? effectiveOrder(meta.labels, pref) : []
  const hidden = new Set(pref?.hidden || [])

  const move = (label: string, dir: -1 | 1) => {
    if (!meta) return
    const table = document.querySelector(`table[data-tk="${meta.h}"]`) as HTMLTableElement | null
    const widths = table ? snapshot(table, meta.h, meta.labels) : {}
    update(meta.h, p => {
      const o = effectiveOrder(meta.labels, p)
      const i = o.indexOf(label),
        j = i + dir
      if (j < 0 || j >= o.length) return p
      ;[o[i], o[j]] = [o[j], o[i]]
      return { ...p, order: o, widths: { ...widths, ...(p.widths || {}) } }
    })
  }
  const toggle = (label: string) => {
    if (!meta) return
    update(meta.h, p => {
      const hs = new Set(p.hidden || [])
      if (hs.has(label)) hs.delete(label)
      else if (meta.labels.length - hs.size > 1) hs.add(label)
      return { ...p, hidden: Array.from(hs) }
    })
  }

  const btn: React.CSSProperties = {
    background: 'var(--byk-surface)',
    color: 'var(--byk-sub)',
    border: '1px solid var(--byk-border)',
    borderRadius: 5,
    fontFamily: "'Poppins',sans-serif",
    fontSize: 12,
    letterSpacing: '0.03em',
    cursor: 'pointer',
    padding: '3px 7px',
  }

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: css }} />
      {active && meta && (
        <div
          data-tk-ui=""
          style={{
            position: 'fixed',
            top: Math.max(active.top - 24, 2),
            right: Math.max(window.innerWidth - active.right, 2),
            zIndex: 60,
          }}
        >
          <button
            type="button"
            style={{ ...btn, whiteSpace: 'nowrap', opacity: open ? 1 : 0.92 }}
            onClick={() => setOpen(o => !o)}
            title="Show, hide and order columns. Drag a header to move it; drag its right edge to resize."
          >
            ⚙ COLUMNS{meta && !own[meta.h] && defaults[meta.h] ? ' · DEFAULT' : ''}
            {pref?.hidden?.length ? ` (${meta.labels.length - pref.hidden.length}/${meta.labels.length})` : ''}
          </button>
          {open && (
            <div
              style={{
                position: 'absolute',
                top: 26,
                right: 0,
                width: 270,
                maxHeight: '60vh',
                overflow: 'auto',
                background: 'var(--byk-surface)',
                border: '1px solid var(--byk-border)',
                borderRadius: 8,
                boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
                padding: 10,
                fontFamily: "'Poppins',sans-serif",
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--byk-dim)',
                  letterSpacing: '0.03em',
                  marginBottom: 8,
                  lineHeight: 1.5,
                }}
              >
                TICK TO SHOW. ↑ ↓ OR DRAG A HEADER TO MOVE. DRAG A HEADER&apos;S RIGHT EDGE TO RESIZE.
              </div>
              {order.map((l, i) => (
                <div
                  key={l}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '3px 0',
                    borderBottom: '1px solid var(--byk-muted)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={!hidden.has(l)}
                    onChange={() => toggle(l)}
                    disabled={!hidden.has(l) && meta.labels.length - hidden.size <= 1}
                    aria-label={`Show ${l}`}
                  />
                  <span
                    style={{
                      flex: 1,
                      fontSize: 13,
                      color: hidden.has(l) ? 'var(--byk-dim)' : 'var(--byk-text)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={l}
                  >
                    {l}
                  </span>
                  <button
                    type="button"
                    style={{ ...btn, padding: '1px 6px' }}
                    disabled={i === 0}
                    onClick={() => move(l, -1)}
                    aria-label={`Move ${l} left`}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    style={{ ...btn, padding: '1px 6px' }}
                    disabled={i === order.length - 1}
                    onClick={() => move(l, 1)}
                    aria-label={`Move ${l} right`}
                  >
                    ↓
                  </button>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 6, marginTop: 10, justifyContent: 'space-between' }}>
                <button
                  type="button"
                  style={btn}
                  onClick={() => resetOne(meta.h)}
                  title={defaults[meta.h] ? 'Go back to the default layout' : 'Go back to the plain table'}
                >
                  RESET TABLE
                </button>
                <button type="button" style={btn} onClick={() => setOpen(false)}>
                  DONE
                </button>
              </div>
              {isSuperAdmin && (
                <div
                  style={{
                    marginTop: 10,
                    paddingTop: 10,
                    borderTop: '1px solid var(--byk-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' }}>
                    DEFAULT LAYOUT FOR ALL COMPANIES
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      style={{ ...btn, color: '#38BDF8', borderColor: '#38BDF8' }}
                      onClick={() => setDefault(meta.h, prefs[meta.h] || {})}
                      title="Everyone who has not changed this table sees it laid out as it is now"
                    >
                      SET AS DEFAULT
                    </button>
                    {defaults[meta.h] && (
                      <button type="button" style={btn} onClick={() => setDefault(meta.h, null)}>
                        CLEAR DEFAULT
                      </button>
                    )}
                  </div>
                  {!confirmReset ? (
                    <button
                      type="button"
                      style={{ ...btn, color: '#F87171', borderColor: '#F87171' }}
                      onClick={() => setConfirmReset(true)}
                      title="Removes every person's saved layouts, on every table, so everyone sees the defaults"
                    >
                      RESET ALL USERS TO DEFAULT
                    </button>
                  ) : (
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12, color: '#F87171' }}>Every user, every table. Sure?</span>
                      <button
                        type="button"
                        style={{ ...btn, color: '#fff', background: '#DC2626', borderColor: '#DC2626' }}
                        onClick={resetEveryone}
                      >
                        YES, RESET ALL
                      </button>
                      <button type="button" style={btn} onClick={() => setConfirmReset(false)}>
                        CANCEL
                      </button>
                    </div>
                  )}
                </div>
              )}
              {note && <div style={{ marginTop: 8, fontSize: 12, color: 'var(--byk-sub)' }}>{note}</div>}
            </div>
          )}
        </div>
      )}
    </>
  )
}
