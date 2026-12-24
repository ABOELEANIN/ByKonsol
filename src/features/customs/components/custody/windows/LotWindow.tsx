'use client'
import type { CustodyM } from '../../../hooks/useCustody'
import { C, Btn, Drawer, Field, Input, Select } from '@/shared/ui/kit'
import { BASIS, nameOf, regimeLabel } from '../../../lib/custody'
import { Search } from '../Search'
import { note } from '../custody-tables'

type Lot = NonNullable<CustodyM['lot']['row']>
type Part = { m: CustodyM; lot: Lot }
type Text = 'declaration_ref' | 'received_on' | 'customs_release_date' | 'origin_document_ref' | 'consignment_ref'
/** A box for one text or day of the lot */
const Typed = ({ m, lot, name, k, day }: Part & { name: string; k: Text; day?: boolean }) => (
  <Field label={name}>
    <Input
      type={day ? 'date' : undefined}
      value={lot[k] || ''}
      onChange={e => m.lot.change(l => ({ ...l, [k]: e.target.value }))}
    />
  </Field>
)
const Goods = ({
  m: {
    supabase,
    lot: { change },
  },
  lot,
}: Part) => (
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
)
const Supplier = ({
  m: {
    supabase,
    lot: { change },
  },
  lot,
}: Part) => (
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
      onType={text => change(l => ({ ...l, partner_uid: null, partner_name: text }))}
    />
  </Field>
)
function LotForm({ m, lot }: Part) {
  const { custodySites } = m
  const { change } = m.lot
  const part = { m, lot }
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
      <Goods {...part} />
      <Field label="LOT NO" required>
        <Input value={lot.lot_no || ''} onChange={e => change(l => ({ ...l, lot_no: e.target.value.toUpperCase() }))} />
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
      <Supplier {...part} />
      <Typed {...part} name="IMPORT DECLARATION" k="declaration_ref" />
      <Typed {...part} name="RECEIVED ON" k="received_on" day />
      <Typed {...part} name="CUSTOMS RELEASE DATE" k="customs_release_date" day />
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
      <Typed {...part} name="ORIGIN DOCUMENT NO" k="origin_document_ref" />
      <Typed {...part} name="CONSIGNMENT" k="consignment_ref" />
    </div>
  )
}

/** A new imported lot. */
export function LotWindow({ m }: { m: CustodyM }) {
  const { busy } = m
  const { row: lot } = m.lot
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
          <Btn disabled={busy} onClick={() => m.lot.save(() => m.saveLot(lot))}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      {lot && <LotForm m={m} lot={lot} />}
      {note(
        'The deadline is the customs release date plus the scheme period plus any approved extension. A saved lot is never changed: its quantities are history.',
      )}
    </Drawer>
  )
}
