'use client'
import type { CustodyM } from '../../../hooks/useCustody'
import { C, Btn, Drawer, Field, Input, Select } from '@/shared/ui/kit'
import { BASIS, nameOf, regimeLabel } from '../../../lib/custody'
import { Search } from '../Search'
import { note } from '../custody-tables'

/** A new imported lot. */
export function LotWindow({ m }: { m: CustodyM }) {
  const { supabase, busy, call, custodySites } = m
  const { row: lot, change } = m.lot
  return (
    <Drawer
      open={!!lot}
      onClose={() => m.lot.close()}
      kicker="IMPORTED LOT"
      title="NEW IMPORTED LOT"
      width={720}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={() => m.lot.close()}>
            CANCEL
          </Btn>
          <Btn disabled={busy} onClick={() => m.lot.save(() => call('fn_cmp_lot_save', { p: lot }, 'Saved'))}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      {lot && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
          <Field label="GOODS/SERVICE" required>
            <Search
              rpc="fn_bom_item_search"
              supabase={supabase}
              value={lot.item_code || ''}
              placeholder="Code or name"
              keyOf={h => h.item_code}
              render={h => `${h.item_code} · ${nameOf(h)} · ${h.base_uom || ''}`}
              onPick={h => change(l => ({ ...l, item_code: h.item_code, uom: h.base_uom }))}
              onType={() => change(l => ({ ...l, item_code: '', uom: null }))}
            />
          </Field>
          <Field label="LOT NO" required>
            <Input
              value={lot.lot_no || ''}
              onChange={e => change(l => ({ ...l, lot_no: e.target.value.toUpperCase() }))}
            />
          </Field>
          <Field label="SITE" required>
            <Select
              value={lot.site_code ?? ''}
              onChange={(v: string) => change(l => ({ ...l, site_code: v }))}
              options={custodySites.map(s => ({
                value: s.site_code ?? '',
                label: `${s.site_code} · ${regimeLabel(s.customs_regime)}`,
              }))}
            />
          </Field>
          <Field label={`QUANTITY${lot.uom ? ' (' + lot.uom + ')' : ''}`} required>
            <Input value={lot.qty || ''} onChange={e => change(l => ({ ...l, qty: e.target.value }))} />
          </Field>
          <Field label="SUPPLIER">
            <Search
              rpc="fn_cmp_partner_search"
              supabase={supabase}
              value={lot.partner_name || ''}
              placeholder="Leave empty for an opening balance"
              keyOf={h => h.name}
              render={h => `${h.name} · ${h.country_code || ''}`}
              onPick={h =>
                change(l => ({
                  ...l,
                  partner_uid: h.partner_uid,
                  partner_name: h.name,
                  origin_country: l?.origin_country || h.country_code,
                }))
              }
              onType={() => change(l => ({ ...l, partner_uid: null, partner_name: '' }))}
            />
          </Field>
          <Field label="IMPORT DECLARATION">
            <Input
              value={lot.declaration_ref || ''}
              onChange={e => change(l => ({ ...l, declaration_ref: e.target.value }))}
            />
          </Field>
          <Field label="RECEIVED ON">
            <Input
              type="date"
              value={lot.received_on || ''}
              onChange={e => change(l => ({ ...l, received_on: e.target.value }))}
            />
          </Field>
          <Field label="CUSTOMS RELEASE DATE">
            <Input
              type="date"
              value={lot.customs_release_date || ''}
              onChange={e => change(l => ({ ...l, customs_release_date: e.target.value }))}
            />
          </Field>
          <Field label="ORIGIN COUNTRY">
            <Input
              value={lot.origin_country || ''}
              maxLength={2}
              placeholder="CN"
              onChange={e => change(l => ({ ...l, origin_country: e.target.value.toUpperCase() }))}
            />
          </Field>
          <Field label="ORIGIN PROOF">
            <Select
              value={lot.origin_basis ?? ''}
              onChange={(v: string) => change(l => ({ ...l, origin_basis: v }))}
              options={BASIS}
            />
          </Field>
          <Field label="ORIGIN DOCUMENT NO">
            <Input
              value={lot.origin_document_ref || ''}
              onChange={e => change(l => ({ ...l, origin_document_ref: e.target.value }))}
            />
          </Field>
          <Field label="CONSIGNMENT">
            <Input
              value={lot.consignment_ref || ''}
              onChange={e => change(l => ({ ...l, consignment_ref: e.target.value }))}
            />
          </Field>
        </div>
      )}
      {note(
        'The deadline is the customs release date plus the scheme period plus any approved extension. A saved lot is never changed: its quantities are history.',
      )}
    </Drawer>
  )
}
