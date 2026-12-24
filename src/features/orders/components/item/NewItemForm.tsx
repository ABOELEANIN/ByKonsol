'use client'
import { useCallback, useEffect, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { createItem, itemMeta } from '../../data/items'
import type { Hit, NewItem } from '../../lib/itemRules'

const kicker = { fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }
const lab: React.CSSProperties = {
  fontFamily: mono,
  fontSize: 11,
  color: C.faint,
  letterSpacing: '0.03em',
  marginBottom: 4,
}

/** What is chosen is always among the choices: a list without it would show its first one, and another would be saved */
const withChosen = <T extends { code: string; name?: string }>(list: T[], code: string) =>
  !code || list.some(x => x.code === code) ? list : [{ code, name: code } as T, ...list]

/** Makes a missing goods/service in the organization's list, without leaving the order */
type FieldsProps = {
  item: NewItem
  set: (part: Partial<NewItem>) => void
  types: { code: string; name: string }[]
  uoms: { code: string; name?: string }[]
  fld: React.CSSProperties
  /** Why the types could not be read */
  unread: React.ReactNode
}
function ItemFields({ item, set, types, uoms, fld, unread }: FieldsProps) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
      <div>
        <div style={lab}>GOODS/SERVICE CODE *</div>
        <input
          aria-label="Goods/service code"
          value={item.item_code}
          onChange={e => set({ item_code: e.target.value.toUpperCase() })}
          style={fld}
        />
      </div>
      <div>
        <div style={lab}>GOODS/SERVICE TYPE</div>
        <select
          aria-label="Goods/service type"
          value={item.type_code}
          onChange={e => set({ type_code: e.target.value })}
          style={fld}
        >
          {withChosen(types, item.type_code).map(t => (
            <option key={t.code} value={t.code}>
              {t.name}
            </option>
          ))}
        </select>
        {unread}
      </div>
      <div style={{ gridColumn: '1 / -1' }}>
        <div style={lab}>DESCRIPTION *</div>
        <input
          aria-label="Description"
          value={item.description}
          onChange={e => set({ description: e.target.value })}
          style={fld}
        />
      </div>
      <div>
        <div style={lab}>UOM</div>
        <select aria-label="UOM" value={item.uom} onChange={e => set({ uom: e.target.value })} style={fld}>
          {withChosen(uoms, item.uom).map(u => (
            <option key={u.code} value={u.code}>
              {u.code}
            </option>
          ))}
        </select>
      </div>
      <div>
        <div style={lab}>HS CODE</div>
        <input aria-label="HS code" value={item.hs_code} onChange={e => set({ hs_code: e.target.value })} style={fld} />
      </div>
    </div>
  )
}

export function NewItemForm({
  supabase,
  kind,
  company,
  start,
  uoms,
  style,
  onCreated,
  onClose,
}: {
  supabase: Db
  kind: 'PO' | 'SO'
  company: string
  start: NewItem
  uoms: { code: string; name?: string }[]
  style: React.CSSProperties
  onCreated: (h: Hit) => void
  onClose: () => void
}) {
  const [item, setItem] = useState(start)
  const [types, setTypes] = useState<{ code: string; name: string }[]>([])
  const [why, setWhy] = useState('')
  const [err, setErr] = useState('')
  const latest = useLatest()
  const [busy, setBusy] = useState(false)
  const set = (part: Partial<NewItem>) => setItem(i => ({ ...i, ...part }))
  const fld: React.CSSProperties = { ...style, width: '100%' }

  const load = useCallback(async () => {
    const newest = latest()
    const answer = await itemMeta(supabase, company)
    if (!newest()) return
    setWhy(unread(answer))
    setTypes((answer.data?.types || []) as { code: string; name: string }[])
  }, [supabase, company, latest])
  useEffect(() => void load(), [load])

  async function create() {
    if (!item.item_code.trim() || !item.description.trim()) {
      setErr('Goods/service code and a description are required')
      return
    }
    setBusy(true)
    setErr('')
    const { data, error } = await createItem(supabase, { p_kind: kind, p_tenant: company, p_item: item })
    setBusy(false)
    if (error) setErr(error.message)
    else onCreated({ ...data, exact: true })
  }

  return (
    <div
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose()
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1300,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        role="dialog"
        aria-label="New goods/service"
        style={{
          background: 'var(--byk-bg)',
          border: '1px solid var(--byk-border)',
          borderRadius: 10,
          padding: 18,
          width: 'min(560px, 100%)',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={kicker}>GOODS &amp; SERVICES MASTER</div>
        <div style={{ fontFamily: exo, fontSize: 18, color: C.text }}>New goods/service</div>
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
          It is added to your organization&apos;s goods &amp; services and this line is linked to it.
        </div>
        <ItemFields {...{ item, set, types, uoms, fld }} unread={<NoAnswer why={why} again={load} />} />
        {err && <div style={{ color: C.red, fontFamily: exo, fontSize: 13 }}>{err}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Btn variant="ghost" color={C.muted} onClick={() => onClose()}>
            CANCEL
          </Btn>
          <Btn disabled={busy} onClick={create}>
            {busy ? 'SAVING…' : 'CREATE GOODS/SERVICE'}
          </Btn>
        </div>
      </div>
    </div>
  )
}
