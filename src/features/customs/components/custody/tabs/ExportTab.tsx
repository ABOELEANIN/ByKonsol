'use client'
import type { CustodyM } from '../../../hooks/useCustody'
import { Tick } from '@/shared/ui/register'
import { Btn, C, Field, Input, Select, mono } from '@/shared/ui/kit'
import { type Row, nameOf } from '../../../lib/custody'
import { Search } from '../Search'
import { note } from '../custody-tables'
import { ExportResult, SavedExports } from './ExportResult'

/** EXPORT CONSUMPTION: what an exported quantity used, shown first and then frozen. */
export function ExportTab({ m }: { m: CustodyM }) {
  const { supabase, busy, schemes, canEdit, exp } = m
  const { ex, res, change, build, proofs } = exp
  return (
    <div style={{ padding: 12 }}>
      {note(
        'Works out which inputs an exported quantity used, through the customs-approved recipe valid on the export date, with losses, scrap and by-products, and deducts them from the import declarations (ICD) in custody: hand-picked ICDs first, then the nearest deadline. PREVIEW changes nothing; SAVE freezes it.',
      )}
      {note('Material bought for a sales order is used for the exports of that order first, and kept for them.')}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 12 }}>
        <Field label="EXPORTED GOODS" required>
          <Search
            rpc="fn_bom_item_search"
            supabase={supabase}
            value={ex.item_code}
            placeholder="Code or name"
            keyOf={h => h.item_code}
            render={h => `${h.item_code} · ${nameOf(h)}${h.has_recipe ? '' : ' · NO RECIPE'}`}
            onPick={h => change(x => ({ ...x, item_code: h.item_code, declaration_line_id: '' }))}
            onType={() => change(x => ({ ...x, item_code: '', declaration_line_id: '' }))}
          />
        </Field>
        <Field label="QUANTITY" required>
          <Input value={ex.qty} onChange={e => change(x => ({ ...x, qty: e.target.value }))} />
        </Field>
        <Field label="EXPORT DATE">
          <Input type="date" value={ex.as_of} onChange={e => change(x => ({ ...x, as_of: e.target.value }))} />
        </Field>
        <Field label="BATCH SIZE">
          <Input
            value={ex.batch_qty}
            placeholder="Same as quantity"
            onChange={e => change(x => ({ ...x, batch_qty: e.target.value }))}
          />
        </Field>
        <Field label="VARIANT CHOICES">
          <Input
            value={ex.choices}
            placeholder="SIZE=XL, WIDTH=150"
            onChange={e => change(x => ({ ...x, choices: e.target.value }))}
          />
        </Field>
        <Field label="EXPORTED LOT">
          <Input
            value={ex.output_lot}
            onChange={e => change(x => ({ ...x, output_lot: e.target.value.toUpperCase() }))}
          />
        </Field>
        <Field label="HAND-PICKED ICDS">
          <Input
            value={ex.pick}
            placeholder="ITEM=ICD/1, ICD/2; ITEM2=ICD/3"
            onChange={e => change(x => ({ ...x, pick: e.target.value }))}
          />
        </Field>
        <Field label="EXPORT DECLARATION LINE">
          <Select
            value={ex.declaration_line_id}
            onChange={v => change(x => ({ ...x, declaration_line_id: v }))}
            placeholder={ex.item_code && !proofs.length ? 'No export declaration for these goods' : 'None'}
            options={(ex.item_code ? proofs : []).map(l => ({
              value: l.line_id,
              label: `${l.declaration_no || '—'} / ${l.line_no} · ${Number(l.quantity) || ''} ${l.uom || ''} · ${l.status}`,
            }))}
          />
        </Field>
        <Field label="SCHEMES">
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 6 }}>
            {schemes.map((s: Row) => (
              <label
                key={s.scheme_code}
                style={{
                  fontFamily: mono,
                  fontSize: 12,
                  color: C.text,
                  display: 'flex',
                  gap: 4,
                  alignItems: 'center',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={ex.schemes.includes(s.scheme_code ?? '')}
                  onChange={e =>
                    change(x => ({
                      ...x,
                      schemes: e.target.checked
                        ? [...x.schemes, s.scheme_code ?? '']
                        : x.schemes.filter((c: string) => c !== s.scheme_code),
                    }))
                  }
                />
                {s.scheme_code}
              </label>
            ))}
          </div>
        </Field>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <Btn variant="ghost" disabled={busy} onClick={() => build(false)}>
            {busy ? 'WORKING…' : 'PREVIEW'}
          </Btn>
          {canEdit && (
            <Btn
              disabled={busy || !res || !!res.committed}
              onClick={() => {
                if (window.confirm('Freeze this export consumption and write the custody off?')) build(true)
              }}
            >
              SAVE
            </Btn>
          )}
        </div>
      </div>

      <FromStock exp={exp} />
      {res && <ExportResult res={res} />}
      <SavedExports m={m} />
    </div>
  )
}

/** Offered once the material of the order is not enough */
function FromStock({ exp: { ex, res, change } }: { exp: CustodyM['exp'] }) {
  if (!ex.from_stock && !res?.not_in_custody?.some(n => n.for_order)) return null
  return (
    <Tick on={ex.from_stock} set={from_stock => change(x => ({ ...x, from_stock }))}>
      TAKE THE REST FROM STOCK
    </Tick>
  )
}
