'use client'

import { Panel, C, Th, Td, mono, exo, Badge, errMsg, Drawer, Btn, Field, Input, Select } from '@/shared/ui/kit'
import { useState } from 'react'
import { itemTypeSave, itemTypeRemove } from '../data/items'
import { KIND_COLOR, fmt, lab, s, num, asRow } from './recipesShared'
import type { Meta, Any } from './recipesShared'
import type { Db } from '@/infra/supabase/types'

export function TypesTable({ meta, onOpen }: { meta: Meta; onOpen: (t: Any) => void }) {
  return (
    <Panel>
      <div style={{ overflow: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
          <thead style={{ background: C.surface }}>
            <tr>
              <Th>CODE</Th>
              <Th>NAME</Th>
              <Th>NAME (ARABIC)</Th>
              <Th>KIND</Th>
              <Th>GOODS &amp; SERVICES</Th>
              <Th>STOCKED</Th>
            </tr>
          </thead>
          <tbody>
            {meta.types.map(t => (
              <tr
                key={t.code}
                onClick={() => onOpen(asRow(t))}
                style={{ cursor: 'pointer' }}
                onMouseEnter={e => (e.currentTarget.style.background = 'rgba(56,189,248,0.05)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <Td style={{ fontFamily: mono, color: C.text }}>{t.code}</Td>
                <Td style={{ fontFamily: exo }}>{t.name}</Td>
                <Td style={{ fontFamily: exo }}>
                  <span dir="rtl">{t.name_ar}</span>
                </Td>
                <Td>
                  <Badge color={KIND_COLOR[t.kind] || C.muted}>{t.kind}</Badge>
                </Td>
                <Td style={{ fontFamily: mono, textAlign: 'right' }}>{fmt(t.items)}</Td>
                <Td style={{ fontFamily: mono }}>{t.is_stocked ? 'Yes' : 'No'}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ ...lab, padding: '10px 16px', borderTop: `1px solid ${C.border}` }}>
        KIND DECIDES HOW GOODS &amp; SERVICES ARE TREATED · ASSEMBLY AND SUB-ASSEMBLY ARE KIND SEMI
      </div>
    </Panel>
  )
}

export function TypeDrawer({
  row,
  meta,
  supabase,
  flash,
  tenant,
  onClose,
  onSaved,
}: {
  row: Any
  meta: Meta
  supabase: Db
  flash: (m: string, ok?: boolean) => void
  tenant: string | null
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row.code
  const [f, setF] = useState<Any>(
    () =>
      ({
        code: s(row.code),
        name: s(row.name),
        name_ar: s(row.name_ar),
        kind: row.kind || 'SEMI',
        prefix: s(row.prefix),
        is_stocked: row.is_stocked !== false,
      }) as Any,
  )
  const [busy, setBusy] = useState(false)
  const w = meta.can_write
  const up = (p: Partial<Any>) => setF(x => ({ ...x, ...p }))
  async function save() {
    setBusy(true)
    const { error } = await itemTypeSave(supabase, { p_tenant: tenant, p_type: f, p_is_new: isNew })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(isNew ? 'Goods/service type added' : 'Goods/service type saved')
    onSaved()
  }
  async function remove() {
    setBusy(true)
    const { error } = await itemTypeRemove(supabase, { p_tenant: tenant, p_code: row.code })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Goods/service type removed')
    onSaved()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width={520}
      kicker="GOODS & SERVICES TYPES"
      title={isNew ? 'New goods/service type' : row.code}
      footer={
        <>
          {!isNew && w && num(row.items) === 0 && (
            <Btn variant="ghost" color="#FB7185" onClick={remove} disabled={busy}>
              REMOVE
            </Btn>
          )}
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            {w ? 'CANCEL' : 'CLOSE'}
          </Btn>
          {w && (
            <Btn disabled={busy || !f.name.trim() || !f.code.trim()} onClick={save}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          )}
        </>
      }
    >
      {isNew && (
        <Field label="TYPE CODE" required>
          <Input
            value={f.code}
            onChange={e => up({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') })}
            placeholder="e.g. ASSEMBLY"
          />
        </Field>
      )}
      <Field label="NAME" required>
        <Input value={f.name} disabled={!w} onChange={e => up({ name: e.target.value })} />
      </Field>
      <Field label="NAME (ARABIC)">
        <Input value={f.name_ar} disabled={!w} dir="rtl" onChange={e => up({ name_ar: e.target.value })} />
      </Field>
      <Field label="KIND" required>
        {w ? (
          <Select
            value={f.kind}
            onChange={(v: string) => up({ kind: v })}
            options={meta.kinds.map(k => ({ value: k, label: k }))}
          />
        ) : (
          <Input value={f.kind} disabled />
        )}
      </Field>
      <Field label="CODE PREFIX">
        <Input
          value={f.prefix}
          disabled={!w}
          onChange={e => up({ prefix: e.target.value.toUpperCase() })}
          placeholder="e.g. ASM-"
        />
      </Field>
      <label style={{ ...lab, display: 'flex', gap: 6, alignItems: 'center' }}>
        <input
          type="checkbox"
          checked={!!f.is_stocked}
          disabled={!w}
          onChange={e => up({ is_stocked: e.target.checked })}
        />
        KEPT IN STOCK
      </label>
      {!isNew && (
        <div style={{ ...lab, marginTop: 12 }}>
          GOODS &amp; SERVICES OF THIS TYPE · <span style={{ color: C.text }}>{fmt(row.items)}</span>
        </div>
      )}
    </Drawer>
  )
}
