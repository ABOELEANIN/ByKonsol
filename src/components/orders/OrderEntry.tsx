'use client'
// PO/SO entry mode per company (18 Dec 2026): MANUAL / SOURCE / BOTH.
// v2 (18 Dec): two on/off switches per order type; at least one stays on.
// v3 (18 Dec): shown as a Settings card like ACCOUNT / SYSTEM / APPEARANCE.
// v4 (18 Dec): Settings shows 2 cards per row; this card is a grid item (outer div display: contents).
// v6 (18 Dec): SettingsCollapse makes every Settings card open/close from its header (remembered per browser).
// Set by the company's Logistics Manager on the Settings page; the Orders screens follow it.
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Btn, C, exo, mono, useToast } from '@/components/ui/kit'

type EntryMode = 'MANUAL' | 'SOURCE' | 'BOTH'

/** Orders screens: which ways of entering orders are allowed for this company. */
export function useOrderEntryMode(company: string, kind: string) {
  const [mode, setMode] = useState<EntryMode>('BOTH')
  useEffect(() => {
    let off = false
    if (!company) {
      setMode('BOTH')
      return
    }
    createClient()
      .rpc('fn_order_entry_get', { p_company: company })
      .then(({ data }) => {
        if (off || !data) return
        const m = (kind === 'SO' ? data.so_mode : data.po_mode) as EntryMode
        setMode(m === 'MANUAL' || m === 'SOURCE' ? m : 'BOTH')
      })
    return () => {
      off = true
    }
  }, [company, kind])
  return { mode, manual: mode !== 'SOURCE', source: mode !== 'MANUAL' }
}

export function OrderEntryNote({ mode, kind }: { mode: EntryMode; kind: string }) {
  if (mode === 'BOTH') return null
  const txt =
    mode === 'MANUAL'
      ? kind === 'SO'
        ? 'Sales orders are entered by hand only. Uploading is switched off in Settings.'
        : 'Purchase orders are entered by hand only. Uploading is switched off in Settings.'
      : kind === 'SO'
        ? 'Sales orders are read from a source only. Adding and editing by hand is switched off in Settings.'
        : 'Purchase orders are read from a source only. Adding and editing by hand is switched off in Settings.'
  return <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, marginBottom: 12 }}>{txt}</div>
}

const toMode = (manual: boolean, source: boolean): EntryMode =>
  manual && source ? 'BOTH' : manual ? 'MANUAL' : 'SOURCE'

function Switch({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        background: 'none',
        border: 'none',
        padding: 0,
        cursor: 'pointer',
        flexShrink: 0,
      }}
    >
      <span
        style={{
          position: 'relative',
          width: 40,
          height: 22,
          borderRadius: 11,
          background: on ? C.blue : 'var(--byk-border, rgba(255,255,255,0.15))',
          transition: 'background .15s',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 3,
            left: on ? 21 : 3,
            width: 16,
            height: 16,
            borderRadius: 8,
            background: '#fff',
            transition: 'left .15s',
          }}
        />
      </span>
      <span style={{ fontFamily: mono, fontSize: 11, color: on ? C.blue : C.faint, minWidth: 28 }}>
        {on ? 'ON' : 'OFF'}
      </span>
    </button>
  )
}

/** Settings page section. Only the company's Logistics Manager sees it. */
export default function OrderEntrySettings() {
  const supabase = createClient()
  const { flash, node } = useToast()
  const [po, setPo] = useState<EntryMode>('BOTH')
  const [so, setSo] = useState<EntryMode>('BOTH')
  const [saved, setSaved] = useState<{ po: EntryMode; so: EntryMode } | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    supabase.rpc('fn_order_entry_get', { p_company: null }).then(({ data }) => {
      if (!data) return
      setPo(data.po_mode)
      setSo(data.so_mode)
      setSaved({ po: data.po_mode, so: data.so_mode })
      setCanEdit(!!data.can_edit)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!canEdit || !saved) return null
  async function save() {
    setBusy(true)
    const { data, error } = await supabase.rpc('fn_order_entry_save', { p_po: po, p_so: so })
    setBusy(false)
    if (error) {
      flash(error.message, false)
      return
    }
    setSaved({ po: data.po_mode, so: data.so_mode })
    flash('Order entry settings saved')
  }
  // Same card look as the ACCOUNT / SYSTEM / APPEARANCE sections of the Settings page.
  const pop = "'Poppins',sans-serif"
  const card: React.CSSProperties = {
    marginBottom: 24,
    background: 'var(--byk-surface)',
    border: '1px solid var(--byk-border)',
    borderRadius: 10,
    overflow: 'hidden',
  }
  const cardHeader: React.CSSProperties = {
    padding: '12px 20px',
    background: 'var(--byk-bg)',
    borderBottom: '1px solid var(--byk-border)',
    fontFamily: pop,
    fontWeight: 700,
    fontSize: 13,
    color: 'var(--byk-sub)',
    letterSpacing: '0.03em',
  }
  const group = (title: string, val: EntryMode, set: (m: EntryMode) => void) => {
    const manual = val !== 'SOURCE',
      source = val !== 'MANUAL'
    const flip = (which: 'manual' | 'source') => {
      const m = which === 'manual' ? !manual : manual
      const sv = which === 'source' ? !source : source
      if (!m && !sv) {
        flash('At least one way of entering orders must stay on', false)
        return
      }
      set(toMode(m, sv))
    }
    const row = (on: boolean, which: 'manual' | 'source', label: string, sub: string) => (
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', marginBottom: 12 }}>
        <Switch on={on} onClick={() => flip(which)} label={label} />
        <span>
          <span style={{ fontFamily: pop, fontSize: 13, color: on ? 'var(--byk-text)' : 'var(--byk-dim)' }}>
            {label}
          </span>
          <span style={{ display: 'block', fontFamily: pop, fontSize: 12, color: 'var(--byk-dim)' }}>{sub}</span>
        </span>
      </div>
    )
    return (
      <div style={{ padding: '12px 20px', borderBottom: '1px solid var(--byk-border)' }}>
        <div
          style={{ fontFamily: pop, fontSize: 12, color: 'var(--byk-sub)', letterSpacing: '0.03em', marginBottom: 10 }}
        >
          {title}
        </div>
        {row(manual, 'manual', 'MANUAL ENTRY', 'Users can add and edit orders by hand.')}
        {row(
          source,
          'source',
          'READ FROM A SOURCE',
          'Users can upload orders from files (order form, Excel, CSV, PDF read by AI).',
        )}
      </div>
    )
  }
  const dirty = po !== saved.po || so !== saved.so
  return (
    <div style={{ display: 'contents' }}>
      <div style={card}>
        <div style={cardHeader}>ORDER ENTRY</div>
        <div
          style={{
            padding: '12px 20px',
            borderBottom: '1px solid var(--byk-border)',
            fontFamily: pop,
            fontSize: 12,
            color: 'var(--byk-dim)',
          }}
        >
          How purchase orders and sales orders are entered in this company. Applies to every user of the company.
        </div>
        {group('PURCHASE ORDERS', po, setPo)}
        {group('SALES ORDERS', so, setSo)}
        <div style={{ padding: '12px 20px', display: 'flex', justifyContent: 'flex-end' }}>
          <Btn disabled={busy || !dirty} onClick={save}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </div>
        {node}
      </div>
    </div>
  )
}

/** Settings page: every card (ACCOUNT, SYSTEM, APPEARANCE, ORDER ENTRY…) opens and closes from its header. */
export function SettingsCollapse() {
  useEffect(() => {
    const root = (document.querySelector('.byk-set2') || document.querySelector('main') || document.body) as HTMLElement
    const KEY = 'byk_settings_closed'
    let closed: string[] = []
    try {
      closed = JSON.parse(localStorage.getItem(KEY) || '[]')
    } catch {
      closed = []
    }
    const save = () => {
      try {
        localStorage.setItem(KEY, JSON.stringify(closed))
      } catch {}
    }
    const cards = () => {
      const all = Array.from(root.querySelectorAll('div')).filter(el => {
        if (el.children.length < 2) return false
        const h = el.firstElementChild as HTMLElement | null
        if (!h || h.tagName !== 'DIV' || h.querySelector('input,select,textarea,button')) return false
        const t = (h.textContent || '').trim()
        if (!t || t.length > 48 || t !== t.toUpperCase() || !/[A-Z]/.test(t)) return false
        const cs = getComputedStyle(el)
        return parseFloat(cs.borderTopWidth) > 0 && parseFloat(cs.borderTopLeftRadius) > 0
      }) as HTMLElement[]
      const top = all.filter(el => !all.some(o => o !== el && o.contains(el)))
      if ((window as any).__bykColLog !== top.length) {
        ;(window as any).__bykColLog = top.length
        console.log('byk-collapse cards', top.length)
      }
      return top
    }
    const wire = () => {
      for (const card of cards()) {
        const head = card.firstElementChild as HTMLElement | null
        if (!head || card.children.length < 2 || head.dataset.bykCol !== undefined) continue
        const name = (head.textContent || '').trim()
        const set = (shut: boolean) => {
          head.dataset.bykCol = shut ? '1' : '0'
          if (shut) card.setAttribute('data-byk-closed', '')
          else card.removeAttribute('data-byk-closed')
          head.setAttribute('aria-expanded', shut ? 'false' : 'true')
        }
        head.setAttribute('role', 'button')
        head.tabIndex = 0
        set(closed.includes(name))
        const flip = () => {
          const shut = head.dataset.bykCol !== '1'
          closed = closed.filter(n => n !== name)
          if (shut) closed.push(name)
          save()
          set(shut)
        }
        ;(head as any).__bykFlip = flip
      }
    }
    wire()
    const mo = new MutationObserver(wire)
    mo.observe(root, { childList: true, subtree: true })
    const hit = (e: Event) => {
      const h = (e.target as HTMLElement | null)?.closest?.('[data-byk-col]') as any
      if (!h || !h.__bykFlip) return
      if (e.type === 'keydown') {
        const k = (e as KeyboardEvent).key
        if (k !== 'Enter' && k !== ' ') return
        e.preventDefault()
      }
      h.__bykFlip()
    }
    document.addEventListener('click', hit, true)
    document.addEventListener('keydown', hit, true)
    return () => {
      mo.disconnect()
      document.removeEventListener('click', hit, true)
      document.removeEventListener('keydown', hit, true)
    }
  }, [])
  return (
    <style>
      {'[data-byk-col]{cursor:pointer;user-select:none;display:flex;justify-content:space-between;align-items:center}' +
        '[data-byk-col]::after{content:"\\25BE";font-size:12px;opacity:.7;transition:transform .15s}' +
        '[data-byk-col="1"]::after{transform:rotate(-90deg)}' +
        '[data-byk-closed]>[data-byk-col]{border-bottom:none !important}' +
        '[data-byk-closed]>*:not([data-byk-col]){display:none !important}'}
    </style>
  )
}
