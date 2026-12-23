'use client'
import { RecordButtons, useSaving } from '../record'
import { useState } from 'react'
import { shownText } from '@/infra/i18n/shown'
import { C, Drawer, Field, Input, exo, mono } from '@/shared/ui/kit'
import { itemxPackRemove, itemxPackSave } from '../../../data/items'
import { packLines, packUnits, shortCode } from '../../../lib/variants'
import { codeOf, grid, inp, lab, s, Search, type Any, type P } from '../shared'

/** The window of one pack: how many units of each variant are in it */
export function PackDrawer({
  row,
  variants,
  supabase,
  tenant,
  flash,
  onClose,
  onSaved,
}: {
  row: Any
  variants: Any[]
  onClose: () => void
  onSaved: () => void
} & Pick<P, 'supabase' | 'tenant' | 'flash'>) {
  const isNew = !row.code
  const [f, setF] = useState<Any>({
    code: s(row.code),
    parent: row.parent,
    name: shownText(s(row.name), s(row.name_ar)),
    name_ar: s(row.name_ar),
    pack_item: s(row.pack_item),
    active: row.active !== false,
  } as Any)
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(((row.lines || []) as Any[]).map(l => [l.code, s(l.qty)])),
  )
  const { busy, run } = useSaving(flash)
  const up = (x: Partial<Any>) => setF(v => ({ ...v, ...x }))
  const total = packUnits(qty)
  const save = () =>
    run(
      itemxPackSave(supabase, {
        p_tenant: tenant,
        p_pack: {
          ...f,
          lines: packLines(qty),
        },
        p_is_new: isNew,
      }),
      'Pack saved',
      onSaved,
    )
  const remove = () => run(itemxPackRemove(supabase, { p_tenant: tenant, p_code: row.code }), 'Pack removed', onSaved)
  return (
    <Drawer
      open
      onClose={onClose}
      width={640}
      kicker={`SIZE RATIO PACKS · ${row.parent}`}
      title={isNew ? 'New pack' : row.code}
      footer={
        <RecordButtons
          busy={busy}
          ready={!!f.code.trim() && !!f.name.trim() && total !== 0}
          onSave={save}
          onClose={onClose}
          onRemove={!isNew && remove}
        />
      }
    >
      <div style={grid(2)}>
        {isNew ? (
          <Field label="PACK CODE" required>
            <Input
              value={f.code}
              onChange={e => up({ code: codeOf(e.target.value) })}
              placeholder={`e.g. ${row.parent}-PP6`}
            />
          </Field>
        ) : (
          <div />
        )}
        <Field label="PACK GOODS (OPTIONAL)">
          <Search
            rpc="fn_itemx_item_search"
            supabase={supabase}
            tenant={tenant}
            value={f.pack_item}
            onPick={h => up({ pack_item: h.code })}
            keyOf={h => h.code}
            render={h => (
              <>
                <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.code}</span>
                <span style={{ fontFamily: exo, color: C.sec, fontSize: 12, flex: 1 }}>{h.name}</span>
              </>
            )}
          />
        </Field>
        <Field label="NAME" required>
          <Input value={f.name} onChange={e => up({ name: e.target.value })} />
        </Field>
      </div>
      <div style={{ ...lab, margin: '12px 0 6px' }}>
        UNITS OF EACH VARIANT IN ONE PACK · TOTAL <span style={{ color: C.text }}>{total}</span>
      </div>
      <div style={grid(4)}>
        {variants.map(v => (
          <label key={v.code} style={{ ...lab, display: 'grid', gap: 4 }}>
            {shortCode(v.code, row.parent)}
            <input
              type="number"
              min={0}
              value={qty[v.code] || ''}
              onChange={e => setQty(q => ({ ...q, [v.code]: e.target.value }))}
              style={inp}
            />
          </label>
        ))}
      </div>
    </Drawer>
  )
}
