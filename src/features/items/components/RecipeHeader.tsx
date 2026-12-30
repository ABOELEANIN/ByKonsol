'use client'

import { C, exo, Badge, Field, Input } from '@/shared/ui/kit'
import { itemDisplayName } from '@/shared/lib/itemName'
import { isoDay } from '@/shared/lib/when'
import { ItemPick } from './ItemPick'
import { lab, s, STATUS_COLOR } from './recipesShared'
import type { RecipeModel } from './useRecipe'

/** The state, the goods that are made, the quantity and the dates. */
export function RecipeHeader({ m }: { m: RecipeModel }) {
  const { id, meta, supabase, tenant, h, up, edit } = m
  return (
    <>
      {!meta.can_write && <div style={{ ...lab, marginBottom: 10 }}>READ ONLY</div>}
      {meta.can_write && h.status !== 'DRAFT' && (
        <div style={{ ...lab, marginBottom: 10 }}>AN APPROVED BILL OF MATERIAL IS NEVER CHANGED · USE NEW VERSION</div>
      )}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
        <Badge color={STATUS_COLOR[h.status] || C.muted}>{h.status}</Badge>
        {h.approved_by && (
          <span style={lab}>
            {h.approved_by} · {isoDay(s(h.approved_at))}
          </span>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr', gap: 12 }}>
        <Field label="GOODS MADE" required>
          {id === null && edit ? (
            <ItemPick
              supabase={supabase}
              tenant={tenant}
              value={h.item_code}
              madeOnly
              onPick={it => up({ item_code: it.item_code, description: it.description, uom: it.base_uom })}
            />
          ) : (
            <Input value={h.item_code} disabled />
          )}
          <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, marginTop: 4 }}>{itemDisplayName(h)}</div>
        </Field>
        <Field label="MAKES (BASE QTY)" required>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <Input
              value={h.base_qty}
              disabled={!edit}
              inputMode="decimal"
              onChange={e => up({ base_qty: e.target.value })}
            />
            <span style={lab}>{h.uom}</span>
          </div>
        </Field>
        <Field label="ALTERNATIVE">
          <Input
            value={h.alternative}
            disabled={!edit || id !== null}
            inputMode="numeric"
            onChange={e => up({ alternative: e.target.value })}
          />
        </Field>
        <Field label="EFFECTIVE FROM" required>
          <Input
            type="date"
            value={h.effective_from}
            disabled={!edit}
            onChange={e => up({ effective_from: e.target.value })}
          />
        </Field>
        <Field label="EFFECTIVE TO">
          <Input
            type="date"
            value={h.effective_to}
            disabled={!edit}
            onChange={e => up({ effective_to: e.target.value })}
          />
        </Field>
      </div>
      <Field label="NOTE">
        <Input value={h.note} disabled={!edit} onChange={e => up({ note: e.target.value })} />
      </Field>
    </>
  )
}
