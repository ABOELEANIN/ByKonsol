'use client'
// PO/SO entry mode per company (18 Dec 2026): MANUAL / SOURCE / BOTH.
// v2 (18 Dec): two on/off switches per order type; at least one stays on.
// v3 (18 Dec): shown as a Settings card like ACCOUNT / SYSTEM / APPEARANCE.
// v4 (18 Dec): Settings shows 2 cards per row; this card is a grid item (outer div display: contents).
// v6 (18 Dec): SettingsCollapse makes every Settings card open/close from its header (remembered per browser).
// Set by the company's Logistics Manager on the Settings page; the Orders screens follow it.
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, C, exo, useToast, Switch } from '@/shared/ui/kit'
import { unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { getEntryMode, saveEntryMode } from '../data/entryMode'

/** A card heading that opens and closes its card. */
type FlipEl = HTMLElement & { __bykFlip?: () => void }

type EntryMode = 'MANUAL' | 'SOURCE' | 'BOTH'

/** Orders screens: which ways of entering orders are allowed for this company. Not read: both, and the person is told. */
export function useOrderEntryMode(company: string, kind: string, flash: (message: string, ok?: boolean) => void) {
  const [mode, setMode] = useState<EntryMode>('BOTH')
  useEffect(() => {
    let off = false
    if (!company) {
      setMode('BOTH')
      return
    }
    getEntryMode(createClient(), company).then(answer => {
      if (off) return
      const failed = unread(answer)
      if (failed) flash(failed, false)
      const m = kind === 'SO' ? answer.data?.so_mode : answer.data?.po_mode
      setMode(m === 'MANUAL' || m === 'SOURCE' ? m : 'BOTH')
    })
    return () => {
      off = true
    }
  }, [company, flash, kind])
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

type WaysProps = {
  title: string
  val: EntryMode
  set: (m: EntryMode) => void
  flash: (message: string, ok?: boolean) => void
}
/** The two switches of one kind of order; at least one stays on */
function Ways({ title, val, set, flash }: WaysProps) {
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
        <span style={{ fontFamily: pop, fontSize: 13, color: on ? 'var(--byk-text)' : 'var(--byk-dim)' }}>{label}</span>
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

/** Settings page section. Only the organization's Logistics Manager sees it, and the Portal Super Admin for the `company` they picked. */
export default function OrderEntrySettings({ company }: { company?: string }) {
  const supabase = createClient()
  const { flash, node } = useToast()
  const [po, setPo] = useState<EntryMode>('BOTH')
  const [so, setSo] = useState<EntryMode>('BOTH')
  const [saved, setSaved] = useState<{ po: EntryMode; so: EntryMode } | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const answer = await getEntryMode(supabase, company ?? null)
    setWhy(unread(answer))
    const data = answer.data
    if (!data) return
    setPo(data.po_mode)
    setSo(data.so_mode)
    setSaved({ po: data.po_mode, so: data.so_mode })
    setCanEdit(!!data.can_edit)
  }, [company, supabase])
  useEffect(() => {
    void load()
  }, [load])
  if (why && !saved) return <NoAnswer why={why} again={() => void load()} />
  if (!canEdit || !saved) return null
  async function save() {
    setBusy(true)
    const { data, error } = await saveEntryMode(supabase, { p_po: po, p_so: so, p_company: company })
    setBusy(false)
    if (error) {
      flash(error.message, false)
      return
    }
    setSaved({ po: data.po_mode, so: data.so_mode })
    flash('Order entry settings saved')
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
          How purchase orders and sales orders are entered in this organization. Applies to every user of the
          organization.
        </div>
        <Ways title="PURCHASE ORDERS" val={po} set={setPo} flash={flash} />
        <Ways title="SALES ORDERS" val={so} set={setSo} flash={flash} />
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

/** The title of a card is short and in capitals. */
const isCardTitle = (t: string) => t.length <= 48 && t === t.toUpperCase() && /[A-Z]/.test(t)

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
        if (!isCardTitle((h.textContent || '').trim())) return false
        const cs = getComputedStyle(el)
        return parseFloat(cs.borderTopWidth) > 0 && parseFloat(cs.borderTopLeftRadius) > 0
      }) as HTMLElement[]
      const top = all.filter(el => !all.some(o => o !== el && o.contains(el)))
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
        ;(head as FlipEl).__bykFlip = flip
      }
    }
    wire()
    const mo = new MutationObserver(wire)
    mo.observe(root, { childList: true, subtree: true })
    const hit = (e: Event) => {
      const h = (e.target as HTMLElement | null)?.closest?.('[data-byk-col]') as FlipEl | null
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
