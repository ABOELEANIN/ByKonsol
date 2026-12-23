'use client'
import type { DetailsM } from './useDetailsTab'
import { C, Field, Input, Select, exo } from '@/shared/ui/kit'
import { lab, DG_CLASSES, opt, grid, Section, Check, Search } from './shared'

export default function DetailsBasics({ m }: { m: DetailsM }) {
  const { supabase, tenant, it, w, up, i, kind, taxOpts, catOpts, ctyOpts } = m
  return (
    <>
      <Section title="CLASSIFICATION" sub="ONE TABLE FOR GOODS & SERVICES">
        <div style={grid(4)}>
          <Field label="CATEGORY">
            <Select
              value={it.category_code}
              style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
              onChange={(v: string) => up({ category_code: v })}
              options={catOpts}
            />
          </Field>
          <Field label="BRAND">
            <Input value={it.brand} disabled={!w} onChange={e => up({ brand: e.target.value })} />
          </Field>
          <Field label="MANUFACTURER">
            <Search
              rpc="fn_itemx_partner_search"
              supabase={supabase}
              tenant={tenant}
              value={it.manufacturer_name || it.manufacturer_partner_uid}
              disabled={!w}
              onPick={h => up({ manufacturer_partner_uid: h.uid, manufacturer_name: h.name })}
              placeholder="Search external organization…"
              keyOf={h => h.uid}
              render={h => (
                <>
                  <span style={{ fontFamily: exo, color: C.text, fontSize: 12, flex: 1 }}>{h.name}</span>
                  <span style={{ ...lab }}>{h.uid}</span>
                </>
              )}
            />
          </Field>
          <Field label="MANUFACTURER PART NO.">
            <Input
              value={it.manufacturer_part_no}
              disabled={!w}
              onChange={e => up({ manufacturer_part_no: e.target.value })}
            />
          </Field>
        </div>
        <div style={{ display: 'flex', gap: 18, marginTop: 10, flexWrap: 'wrap' }}>
          <Check
            label="THIS IS A SERVICE (NO STOCK)"
            checked={!!it.is_service}
            disabled={!w || i.lot_tracked || i.serial_tracked}
            onChange={v => up({ is_service: v })}
          />
          <span style={lab}>
            BUY <span style={{ color: C.text }}>{i.is_purchasable ? 'Yes' : 'No'}</span> · SELL{' '}
            <span style={{ color: C.text }}>{i.is_sellable ? 'Yes' : 'No'}</span> · MAKE{' '}
            <span style={{ color: C.text }}>{i.is_manufacturable ? 'Yes' : 'No'}</span> · KIND{' '}
            <span style={{ color: C.text }}>{kind || '—'}</span>
          </span>
        </div>
      </Section>

      <Section title="TAX & E-INVOICE">
        <div style={grid(4)}>
          <Field label="SALES TAX">
            <Select
              value={it.tax_code}
              style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
              onChange={(v: string) => up({ tax_code: v })}
              options={taxOpts}
            />
          </Field>
          <Field label="PURCHASE TAX">
            <Select
              value={it.purchase_tax_code}
              style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
              onChange={(v: string) => up({ purchase_tax_code: v })}
              options={taxOpts}
            />
          </Field>
          <Field label="E-INVOICE CODE TYPE">
            <Select
              value={it.einvoice_code_type}
              style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
              onChange={(v: string) => up({ einvoice_code_type: v, einvoice_code: v ? it.einvoice_code : '' })}
              options={[
                { value: '', label: '—' },
                { value: 'EGS', label: 'EGS (internal code)' },
                { value: 'GS1', label: 'GS1 (GTIN)' },
              ]}
            />
          </Field>
          <Field label="E-INVOICE GOODS/SERVICE CODE">
            <Input
              value={it.einvoice_code}
              disabled={!w || !it.einvoice_code_type}
              onChange={e => up({ einvoice_code: e.target.value.toUpperCase() })}
            />
          </Field>
        </div>
      </Section>

      {!it.is_service && (
        <Section title="DANGEROUS GOODS & DIMENSIONS">
          <div style={{ marginBottom: 10 }}>
            <Check
              label="DANGEROUS GOODS"
              checked={!!it.is_hazardous}
              disabled={!w}
              onChange={v =>
                up(v ? { is_hazardous: true } : { is_hazardous: false, un_number: '', dg_class: '', packing_group: '' })
              }
            />
          </div>
          <div style={grid(4)}>
            <Field label="UN NUMBER">
              <Input
                value={it.un_number}
                disabled={!w || !it.is_hazardous}
                placeholder="e.g. 1993"
                onChange={e => up({ un_number: e.target.value.replace(/[^0-9]/g, '').slice(0, 4) })}
              />
            </Field>
            <Field label="DG CLASS">
              <Select
                value={it.dg_class}
                style={!w || !it.is_hazardous ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                onChange={(v: string) => up({ dg_class: v })}
                options={[{ value: '', label: '—' }, ...opt(DG_CLASSES)]}
              />
            </Field>
            <Field label="PACKING GROUP">
              <Select
                value={it.packing_group}
                style={!w || !it.is_hazardous ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                onChange={(v: string) => up({ packing_group: v })}
                options={[{ value: '', label: '—' }, ...opt(['I', 'II', 'III'])]}
              />
            </Field>
            <div />
            <Field label="LENGTH (M)">
              <Input type="number" value={it.length_m} disabled={!w} onChange={e => up({ length_m: e.target.value })} />
            </Field>
            <Field label="WIDTH (M)">
              <Input
                type="number"
                value={it.width_m}
                disabled={!w || i.status !== 'DRAFT'}
                onChange={e => up({ width_m: e.target.value })}
              />
            </Field>
            <Field label="HEIGHT (M)">
              <Input type="number" value={it.height_m} disabled={!w} onChange={e => up({ height_m: e.target.value })} />
            </Field>
            <Field label="MAX STACK">
              <Input
                type="number"
                value={it.max_stack}
                disabled={!w || !it.stackable}
                onChange={e => up({ max_stack: e.target.value })}
              />
            </Field>
          </div>
          <div style={{ marginTop: 6 }}>
            <Check
              label="STACKABLE"
              checked={!!it.stackable}
              disabled={!w}
              onChange={v => up(v ? { stackable: true } : { stackable: false, max_stack: '' })}
            />
          </div>
        </Section>
      )}

      {!it.is_service && (
        <Section title="ORIGIN & EXPORT CONTROL" sub="DEFAULT FOR NEW LOTS · EACH LOT KEEPS ITS OWN ORIGIN">
          <div style={grid(4)}>
            <Field label="DEFAULT COUNTRY OF ORIGIN">
              <Select
                value={it.default_origin_country}
                style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                onChange={(v: string) => up({ default_origin_country: v })}
                options={ctyOpts}
              />
            </Field>
            <Field label="EXPORT CONTROL CLASS (ECCN)">
              <Input
                value={it.export_control_class}
                disabled={!w}
                placeholder="e.g. EAR99, 5A002"
                onChange={e => up({ export_control_class: e.target.value.toUpperCase() })}
              />
            </Field>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <Check
                label="DUAL-USE GOODS"
                checked={!!it.is_dual_use}
                disabled={!w}
                onChange={v => up({ is_dual_use: v })}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <Check
                label="EXPORT LICENCE REQUIRED"
                checked={!!it.export_licence_required}
                disabled={!w}
                onChange={v => up({ export_licence_required: v })}
              />
            </div>
          </div>
        </Section>
      )}
    </>
  )
}
