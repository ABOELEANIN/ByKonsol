'use client'
import { useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { Btn, C, Drawer, errMsg } from '@/shared/ui/kit'
import { itemSave } from '../../data/items'
import { attrsOf, formOf, payloadOf, s, type ItemRow, type Meta } from '../../lib/itemForm'
import { lab } from '../itemStyles'
import { HsField } from './HsField'
import { ItemFacts, ItemNames } from './ItemFields'
import { OwnColumns } from './OwnColumns'

const READ_ONLY = 'READ ONLY · ONLY YOUR LOGISTICS MANAGER CAN CHANGE GOODS & SERVICES'

const Added = ({ row }: { row: ItemRow }) => (
  <div style={{ ...lab, marginTop: 10 }}>
    {row.organization_uid} · ADDED {new Date(row.created_at).toLocaleDateString()}
    {row.approved_at ? ` · APPROVED ${new Date(row.approved_at).toLocaleDateString()}` : ''}
  </div>
)
const complete = (f: ReturnType<typeof formOf>, isNew: boolean) =>
  !!s(f.description).trim() && (!isNew || !!s(f.item_code).trim())

/** The window of one of the goods and services, or a new one */
export function ItemDrawer({
  row,
  meta,
  supabase,
  flash,
  tenant,
  onClose,
  onSaved,
}: {
  row: ItemRow | null
  meta: Meta
  supabase: Db
  flash: (m: string, ok?: boolean) => void
  tenant: string | null
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row
  const [f, setF] = useState(() => formOf(row))
  const [busy, setBusy] = useState(false)
  const w = meta.can_write
  const form = { f, row, meta, w, up: (p: Partial<ItemRow>) => setF(x => ({ ...x, ...p })) }

  async function save() {
    const { attrs, wrong } = attrsOf(f, meta.columns)
    if (wrong) return flash(wrong, false)
    const item = payloadOf(f, row, attrs)
    setBusy(true)
    const { error } = await itemSave(supabase, {
      p_tenant: tenant,
      p_item: item,
      p_is_new: isNew,
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(isNew ? `${item.item_code} added` : `${item.item_code} saved`)
    onSaved()
  }

  return (
    <Drawer
      open
      onClose={onClose}
      width={600}
      kicker={`GOODS & SERVICES · ${(meta.organization_name || '').toUpperCase()}`}
      title={isNew ? 'New goods/service' : row.item_code}
      footer={
        <>
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            {w ? 'CANCEL' : 'CLOSE'}
          </Btn>
          {w && (
            <Btn disabled={busy || !complete(f, isNew)} onClick={save}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          )}
        </>
      }
    >
      {!w && <div style={{ ...lab, marginBottom: 10 }}>{READ_ONLY}</div>}
      <ItemNames {...form} />
      <HsField {...form} supabase={supabase} />
      <ItemFacts {...form} />
      {meta.columns.length > 0 && <OwnColumns {...form} setF={setF} />}
      {row && <Added row={row} />}
    </Drawer>
  )
}
