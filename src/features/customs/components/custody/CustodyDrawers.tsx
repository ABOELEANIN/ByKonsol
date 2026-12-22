'use client'
import type { CustodyM } from './useCustody'
import { Fragment } from 'react'
import { Btn, C, Drawer, Field, Input, Select, mono } from '@/shared/ui/kit'
import { Any, REGIMES, BASIS, REASONS, qty, dt, regimeLabel, nameOf, Search } from './custody-shared'
import { note, linesTable, allocTable } from './custody-tables'

export default function CustodyDrawers({ m }: { m: CustodyM }) {
  const {
    supabase,
    home,
    busy,
    site,
    setSite,
    lot,
    setLot,
    rel,
    setRel,
    view,
    setView,
    recv,
    setRecv,
    call,
    canEdit,
    sites,
    custodySites,
    receiveIcd,
    reverse,
  } = m
  return (
    <>
      <Drawer
        open={!!site}
        onClose={() => setSite(null)}
        kicker="CUSTOMS SITE"
        title={site?._new ? 'NEW SITE' : site?.site_code || ''}
        width={560}
        footer={
          <>
            <span style={{ flex: 1 }} />
            <Btn variant="ghost" color={C.muted} onClick={() => setSite(null)}>
              CANCEL
            </Btn>
            <Btn
              disabled={busy}
              onClick={async () => {
                if (await call('fn_cmp_site_save', { p: site }, 'Saved')) setSite(null)
              }}
            >
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          </>
        }
      >
        {site && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
            <Field label="SITE CODE" required>
              <Input
                value={site.site_code || ''}
                maxLength={20}
                style={!site._new ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                onChange={e =>
                  setSite((s: Any) => ({ ...s, site_code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') }))
                }
              />
            </Field>
            <Field label="CUSTOMS REGIME" required>
              <Select
                value={site.customs_regime}
                onChange={(v: string) => setSite((s: Any) => ({ ...s, customs_regime: v }))}
                options={REGIMES}
              />
            </Field>
            <Field label="NAME (ENGLISH)" required>
              <Input
                value={site.name_en || ''}
                onChange={e => setSite((s: Any) => ({ ...s, name_en: e.target.value }))}
              />
            </Field>
            <Field label="NAME (ARABIC)">
              <Input
                dir="rtl"
                value={site.name_ar || ''}
                onChange={e => setSite((s: Any) => ({ ...s, name_ar: e.target.value }))}
              />
            </Field>
            <Field label="VALID FROM">
              <Input
                type="date"
                value={dt(site.effective_from)}
                style={!site._new ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                onChange={e => setSite((s: Any) => ({ ...s, effective_from: e.target.value }))}
              />
            </Field>
            <Field label="VALID TO">
              <Input
                type="date"
                value={dt(site.effective_to)}
                onChange={e => setSite((s: Any) => ({ ...s, effective_to: e.target.value }))}
              />
            </Field>
          </div>
        )}
        {note(
          'Lots received at a temporary admission, drawback, free zone or economic zone site are under customs custody. The regime of a site with lots cannot change.',
        )}
      </Drawer>

      <Drawer
        open={!!lot}
        onClose={() => setLot(null)}
        kicker="IMPORTED LOT"
        title="NEW IMPORTED LOT"
        width={720}
        footer={
          <>
            <span style={{ flex: 1 }} />
            <Btn variant="ghost" color={C.muted} onClick={() => setLot(null)}>
              CANCEL
            </Btn>
            <Btn
              disabled={busy}
              onClick={async () => {
                if (await call('fn_cmp_lot_save', { p: lot }, 'Saved')) setLot(null)
              }}
            >
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          </>
        }
      >
        {lot && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
            <Field label="ITEM" required>
              <Search
                rpc="fn_bom_item_search"
                supabase={supabase}
                value={lot.item_code || ''}
                placeholder="Code or name"
                keyOf={h => h.item_code}
                render={h => `${h.item_code} · ${nameOf(h)} · ${h.base_uom || ''}`}
                onPick={h => setLot((l: Any) => ({ ...l, item_code: h.item_code, uom: h.base_uom }))}
              />
            </Field>
            <Field label="LOT NO" required>
              <Input
                value={lot.lot_no || ''}
                onChange={e => setLot((l: Any) => ({ ...l, lot_no: e.target.value.toUpperCase() }))}
              />
            </Field>
            <Field label="SITE" required>
              <Select
                value={lot.site_code}
                onChange={(v: string) => setLot((l: Any) => ({ ...l, site_code: v }))}
                options={custodySites.map(s => ({
                  value: s.site_code,
                  label: `${s.site_code} · ${regimeLabel(s.customs_regime)}`,
                }))}
              />
            </Field>
            <Field label={`QUANTITY${lot.uom ? ' (' + lot.uom + ')' : ''}`} required>
              <Input value={lot.qty || ''} onChange={e => setLot((l: Any) => ({ ...l, qty: e.target.value }))} />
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
                  setLot((l: Any) => ({
                    ...l,
                    partner_uid: h.partner_uid,
                    partner_name: h.name,
                    origin_country: l.origin_country || h.country_code,
                  }))
                }
              />
            </Field>
            <Field label="IMPORT DECLARATION">
              <Input
                value={lot.declaration_ref || ''}
                onChange={e => setLot((l: Any) => ({ ...l, declaration_ref: e.target.value }))}
              />
            </Field>
            <Field label="RECEIVED ON">
              <Input
                type="date"
                value={lot.received_on || ''}
                onChange={e => setLot((l: Any) => ({ ...l, received_on: e.target.value }))}
              />
            </Field>
            <Field label="CUSTOMS RELEASE DATE">
              <Input
                type="date"
                value={lot.customs_release_date || ''}
                onChange={e => setLot((l: Any) => ({ ...l, customs_release_date: e.target.value }))}
              />
            </Field>
            <Field label="ORIGIN COUNTRY">
              <Input
                value={lot.origin_country || ''}
                maxLength={2}
                placeholder="CN"
                onChange={e => setLot((l: Any) => ({ ...l, origin_country: e.target.value.toUpperCase() }))}
              />
            </Field>
            <Field label="ORIGIN PROOF">
              <Select
                value={lot.origin_basis}
                onChange={(v: string) => setLot((l: Any) => ({ ...l, origin_basis: v }))}
                options={BASIS}
              />
            </Field>
            <Field label="ORIGIN DOCUMENT NO">
              <Input
                value={lot.origin_document_ref || ''}
                onChange={e => setLot((l: Any) => ({ ...l, origin_document_ref: e.target.value }))}
              />
            </Field>
            <Field label="CONSIGNMENT">
              <Input
                value={lot.consignment_ref || ''}
                onChange={e => setLot((l: Any) => ({ ...l, consignment_ref: e.target.value }))}
              />
            </Field>
          </div>
        )}
        {note(
          'The deadline is the customs release date plus the scheme period plus any approved extension. A saved lot is never changed: its quantities are history.',
        )}
      </Drawer>

      <Drawer
        open={!!recv}
        onClose={() => setRecv(null)}
        kicker="RECEIVE INTO CUSTODY"
        title={recv?.declaration_no || ''}
        width={560}
        footer={
          <>
            <span style={{ flex: 1 }} />
            <Btn variant="ghost" color={C.muted} onClick={() => setRecv(null)}>
              CANCEL
            </Btn>
            <Btn disabled={busy} onClick={receiveIcd}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          </>
        }
      >
        {recv && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
            <Field label="SITE" required>
              <Select
                value={recv.site_code}
                onChange={(v: string) => setRecv((r: Any) => ({ ...r, site_code: v }))}
                options={sites.map(s => ({
                  value: s.site_code,
                  label: `${s.site_code} · ${regimeLabel(s.customs_regime)}`,
                }))}
              />
            </Field>
            <Field label="SUPPLIER">
              <Search
                rpc="fn_cmp_partner_search"
                supabase={supabase}
                value={recv.partner_name || ''}
                placeholder="Leave empty for an opening balance"
                keyOf={h => h.name}
                render={h => `${h.name} · ${h.country_code || ''}`}
                onPick={h => setRecv((r: Any) => ({ ...r, partner_uid: h.partner_uid, partner_name: h.name }))}
              />
            </Field>
          </div>
        )}
        {note(
          'Every item line of this ICD not yet in custody becomes a lot named ICD no/line no. Origin, regime, value and release date are taken from the ICD.',
        )}
      </Drawer>

      <Drawer
        open={!!rel}
        onClose={() => setRel(null)}
        kicker="RELEASE WITHOUT EXPORT"
        title={rel ? `${rel.item_code} / ${rel.lot_no}` : ''}
        width={520}
        footer={
          <>
            <span style={{ flex: 1 }} />
            <Btn variant="ghost" color={C.muted} onClick={() => setRel(null)}>
              CANCEL
            </Btn>
            <Btn
              disabled={busy}
              onClick={async () => {
                if (await call('fn_cmp_release_save', { p: rel }, 'Saved')) setRel(null)
              }}
            >
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          </>
        }
      >
        {rel && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
            <Field label="REASON" required>
              <Select
                value={rel.reason}
                onChange={(v: string) => setRel((r: Any) => ({ ...r, reason: v }))}
                options={REASONS}
              />
            </Field>
            <Field label={`QUANTITY (MAX ${qty(rel.max)} ${rel.uom || ''})`} required>
              <Input value={rel.qty || ''} onChange={e => setRel((r: Any) => ({ ...r, qty: e.target.value }))} />
            </Field>
            <Field label="DATE">
              <Input
                type="date"
                value={rel.released_on || ''}
                onChange={e => setRel((r: Any) => ({ ...r, released_on: e.target.value }))}
              />
            </Field>
            <Field label="CUSTOMS DECLARATION">
              <Input
                value={rel.declaration_ref || ''}
                onChange={e => setRel((r: Any) => ({ ...r, declaration_ref: e.target.value }))}
              />
            </Field>
            <div style={{ gridColumn: '1 / -1' }}>
              <Field label="NOTE">
                <Input value={rel.note || ''} onChange={e => setRel((r: Any) => ({ ...r, note: e.target.value }))} />
              </Field>
            </div>
          </div>
        )}
      </Drawer>

      <Drawer
        open={!!view}
        onClose={() => setView(null)}
        kicker="EXPORT CONSUMPTION"
        title={view ? `#${view.consumption_id} · ${view.output_item}` : ''}
        width={1100}
        footer={
          <>
            <span style={{ flex: 1 }} />
            {canEdit &&
              view &&
              view.kind !== 'REVERSAL' &&
              !(home.consumptions || []).find((c: Any) => c.consumption_id === view.consumption_id)?.reversed && (
                <Btn variant="ghost" color="#EF4444" disabled={busy} onClick={() => reverse(view.consumption_id)}>
                  REVERSE
                </Btn>
              )}
            <Btn variant="ghost" color={C.muted} onClick={() => setView(null)}>
              CLOSE
            </Btn>
          </>
        }
      >
        {view && (
          <Fragment>
            {note(
              `${qty(view.qty)} ${view.uom} · ${dt(view.as_of)} · ${(view.scheme_codes || []).join(', ')} · RECIPE ${view.recipe_id} V${view.recipe_version}${view.kind === 'REVERSAL' ? ` · REVERSAL OF #${view.reverses_id}` : ''}`,
            )}
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '10px 0 6px' }}>
              LOTS TAKEN FROM CUSTODY
            </div>
            {allocTable(view.allocations || [])}
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>ALL LEVELS</div>
            {linesTable(view.lines || [], false)}
          </Fragment>
        )}
      </Drawer>
    </>
  )
}
