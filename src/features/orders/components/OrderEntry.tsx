'use client'
// PO/SO entry mode per company (18 Dec 2026): MANUAL / SOURCE / BOTH.
// v2 (18 Dec): two on/off switches per order type; at least one stays on.
// Set by the company's Logistics Manager on the Settings page; the Orders screens follow it.
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, C, exo, useToast, Switch } from '@/shared/ui/kit'
import { unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { SettingsCard } from '@/shared/ui/SettingsCard'
import { getEntryMode, saveEntryMode } from '../data/entryMode'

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

const pop = "'Poppins',sans-serif"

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
    <SettingsCard id="order-entry" icon="order-entry-settings" title="ORDER ENTRY SETTINGS">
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
    </SettingsCard>
  )
}
