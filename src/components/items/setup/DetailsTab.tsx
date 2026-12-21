// Item setup: DETAILS tab (item.item + side tables) and the item files section.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Badge, Btn, C, Empty, Field, Input, Panel, Select, Td, Th, errMsg, exo, mono } from '@/components/ui/kit'
import { todayIso } from '@/lib/format'
import {
  type Any,
  s,
  lab,
  fmt,
  BILLING,
  BILLING_LABEL,
  DUR_UNITS,
  PERIODS,
  DG_CLASSES,
  FILE_KINDS,
  opt,
  grid,
  Section,
  Check,
  Search,
  type P,
} from './shared'

// ================================================================ ITEM DETAILS
export function DetailsTab({ meta, supabase, tenant, flash, initialItem }: P & { initialItem?: string }) {
  const [code, setCode] = useState(s(initialItem).toUpperCase())
  const [d, setD] = useState<Any | null>(null)
  const [it, setIt] = useState<Any>({})
  const [mf, setMf] = useState<Any | null>(null)
  const [tr, setTr] = useState<Any | null>(null)
  const [sv, setSv] = useState<Any | null>(null)
  const [cust, setCust] = useState<Any[]>([])
  const [subs, setSubs] = useState<Any[]>([])
  const [packs, setPacks] = useState<Any[]>([])
  const [busy, setBusy] = useState(false)
  const w = !!meta.can_write
  const flashRef = useRef(flash)
  flashRef.current = flash

  const apply = (x: Any) => {
    setD(x)
    const i = x.item || {}
    setIt({
      is_service: !!i.is_service,
      category_code: s(i.category_code),
      brand: s(i.brand),
      manufacturer_partner_uid: s(i.manufacturer_partner_uid),
      manufacturer_name: s(x.manufacturer_name),
      manufacturer_part_no: s(i.manufacturer_part_no),
      tax_code: s(i.tax_code),
      purchase_tax_code: s(i.purchase_tax_code),
      einvoice_code: s(i.einvoice_code),
      einvoice_code_type: s(i.einvoice_code_type),
      is_hazardous: !!i.is_hazardous,
      un_number: s(i.un_number),
      dg_class: s(i.dg_class),
      packing_group: s(i.packing_group),
      length_m: s(i.length_m),
      width_m: s(i.width_m),
      height_m: s(i.height_m),
      stackable: i.stackable !== false,
      max_stack: s(i.max_stack),
      default_origin_country: s(i.default_origin_country),
      export_control_class: s(i.export_control_class),
      is_dual_use: !!i.is_dual_use,
      export_licence_required: !!i.export_licence_required,
    })
    const sx = (o: Any | null) =>
      o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'boolean' ? v : s(v)])) : null
    setMf(sx(x.manfacture))
    setTr(sx(x.trade))
    setSv(sx(x.service))
    setCust(
      ((x.customers || []) as Any[]).map(c => ({
        partner_uid: c.partner_uid,
        name: s(c.name),
        code: s(c.code),
        description: s(c.description),
      })),
    )
    setSubs(
      ((x.substitutes || []) as Any[]).map(c => ({
        code: c.code,
        name: s(c.name),
        priority: s(c.priority),
        ratio: s(c.ratio),
        from: s(c.from),
        to: s(c.to),
        note: s(c.note),
      })),
    )
    setPacks(
      ((x.packs || []) as Any[]).map(k => ({
        pack_code: s(k.pack_code),
        qty_in_base: s(k.qty_in_base),
        is_purchase: !!k.is_purchase,
        barcode: s(k.barcode),
        length_m: s(k.length_m),
        width_m: s(k.width_m),
        height_m: s(k.height_m),
        gross_weight_kg: s(k.gross_weight_kg),
        stackable: k.stackable !== false,
        max_stack: s(k.max_stack),
      })),
    )
  }
  const load = useCallback(
    async (c: string) => {
      if (!c) {
        setD(null)
        return
      }
      const { data, error } = await supabase.rpc('fn_itemx_get', { p_tenant: tenant, p_item: c })
      if (error) {
        flashRef.current(errMsg(error), false)
        setD(null)
        return
      }
      apply(data as Any)
    },
    [supabase, tenant],
  )
  useEffect(() => {
    load(code)
  }, [code, load])

  const up = (x: Any) => setIt(v => ({ ...v, ...x }))
  async function save() {
    setBusy(true)
    const { manufacturer_name, ...item } = it
    const { data, error } = await supabase.rpc('fn_itemx_save', {
      p_tenant: tenant,
      p_item: code,
      p_data: {
        item,
        manfacture: mf,
        trade: tr,
        service: sv,
        customers: cust
          .filter(c => c.partner_uid)
          .map(c => ({ partner_uid: c.partner_uid, code: c.code, description: c.description })),
        substitutes: subs
          .filter(c => c.code)
          .map(c => ({ code: c.code, priority: c.priority, ratio: c.ratio, from: c.from, to: c.to, note: c.note })),
        packs: packs.filter(k => k.pack_code && k.qty_in_base),
      },
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    apply(data as Any)
    flash('Item details saved')
  }

  const i = d?.item || {}
  const kind = s(d?.type_kind)
  const taxOpts = [
    { value: '', label: '—' },
    ...((meta.tax_codes || []) as Any[])
      .filter(t => t.active)
      .map(t => ({ value: t.tax_code, label: `${t.tax_code} · ${t.name_en}` })),
  ]
  const catOpts = [
    { value: '', label: '—' },
    ...((meta.categories || []) as Any[])
      .filter(c => c.active)
      .map(c => ({ value: c.code, label: `${c.code} · ${c.name}` })),
  ]
  const plOpts = [
    { value: '', label: '—' },
    ...((meta.price_lists || []) as Any[]).map(c => ({ value: c.code, label: `${c.code} · ${c.currency}` })),
  ]
  const ctyOpts = [
    { value: '', label: '—' },
    ...((meta.countries || []) as Any[]).map(c => ({ value: c.code, label: `${c.code} · ${c.name}` })),
  ]
  const svcOpts = [
    { value: '', label: '—' },
    ...((meta.services || []) as Any[]).map(c => ({
      value: `${c.tenant_id}|${c.row_key}`,
      label: `${c.code} · ${c.name}${c.unit ? ' · ' + c.unit : ''}`,
    })),
  ]
  const upPack = (n: number, x: Any) => setPacks(v => v.map((k, j) => (j === n ? { ...k, ...x } : k)))
  const rtOpts = [
    { value: '', label: '—' },
    ...((meta.routings || []) as Any[]).map(c => ({ value: c.code, label: `${c.code} · ${c.name}` })),
  ]
  const num = (label: string, o: Any | null, set: (f: (v: Any) => Any) => void, k: string, dis?: boolean) => (
    <Field label={label}>
      <Input
        type="number"
        value={s(o?.[k])}
        disabled={!w || dis || !o}
        onChange={(e: any) => set((v: Any) => ({ ...v, [k]: e.target.value }))}
      />
    </Field>
  )

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Panel>
        <div style={{ padding: '12px 16px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={lab}>ITEM</span>
          <div style={{ width: 420 }}>
            <Search
              rpc="fn_itemx_item_search"
              supabase={supabase}
              tenant={tenant}
              value={code}
              onPick={h => setCode(h.code)}
              placeholder="Search item code or name…"
              keyOf={h => h.code}
              render={h => (
                <>
                  <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.code}</span>
                  <span
                    style={{
                      fontFamily: exo,
                      color: C.sec,
                      fontSize: 12,
                      flex: 1,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {h.name}
                  </span>
                  <Badge color={C.muted}>{h.type}</Badge>
                  {h.is_template && <Badge color="#FB923C">STYLE</Badge>}
                </>
              )}
            />
          </div>
          {d && (
            <>
              <span style={{ fontFamily: exo, color: C.text }}>{i.description}</span>
              <Badge color={C.muted}>{i.type_code}</Badge>
              <Badge color={i.status === 'ACTIVE' ? '#22C55E' : '#94A3B8'}>{i.status}</Badge>
              {i.parent_code && (
                <span style={lab}>
                  VARIANT OF <span style={{ color: C.text }}>{i.parent_code}</span>
                </span>
              )}
              <span style={{ ...lab, marginLeft: 'auto' }}>
                LAST CHANGED{' '}
                <span style={{ color: C.text }}>{i.updated_at ? new Date(i.updated_at).toLocaleString() : '—'}</span>
                {i.updated_by && (
                  <>
                    {' '}
                    · BY <span style={{ color: C.text }}>{i.updated_by}</span>
                  </>
                )}
              </span>
              {w && (
                <Btn disabled={busy} onClick={save}>
                  {busy ? 'SAVING…' : 'SAVE'}
                </Btn>
              )}
            </>
          )}
        </div>
      </Panel>
      {!d ? (
        <Panel>
          <Empty>PICK AN ITEM</Empty>
        </Panel>
      ) : (
        <>
          <Section title="CLASSIFICATION" sub="ONE ITEM TABLE FOR GOODS AND SERVICES">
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
                <Input value={it.brand} disabled={!w} onChange={(e: any) => up({ brand: e.target.value })} />
              </Field>
              <Field label="MANUFACTURER">
                <Search
                  rpc="fn_itemx_partner_search"
                  supabase={supabase}
                  tenant={tenant}
                  value={it.manufacturer_name || it.manufacturer_partner_uid}
                  disabled={!w}
                  onPick={h => up({ manufacturer_partner_uid: h.uid, manufacturer_name: h.name })}
                  placeholder="Search partner…"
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
                  onChange={(e: any) => up({ manufacturer_part_no: e.target.value })}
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
              <Field label="E-INVOICE ITEM CODE">
                <Input
                  value={it.einvoice_code}
                  disabled={!w || !it.einvoice_code_type}
                  onChange={(e: any) => up({ einvoice_code: e.target.value.toUpperCase() })}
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
                    up(
                      v
                        ? { is_hazardous: true }
                        : { is_hazardous: false, un_number: '', dg_class: '', packing_group: '' },
                    )
                  }
                />
              </div>
              <div style={grid(4)}>
                <Field label="UN NUMBER">
                  <Input
                    value={it.un_number}
                    disabled={!w || !it.is_hazardous}
                    placeholder="e.g. 1993"
                    onChange={(e: any) => up({ un_number: e.target.value.replace(/[^0-9]/g, '').slice(0, 4) })}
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
                  <Input
                    type="number"
                    value={it.length_m}
                    disabled={!w}
                    onChange={(e: any) => up({ length_m: e.target.value })}
                  />
                </Field>
                <Field label="WIDTH (M)">
                  <Input
                    type="number"
                    value={it.width_m}
                    disabled={!w || i.status !== 'DRAFT'}
                    onChange={(e: any) => up({ width_m: e.target.value })}
                  />
                </Field>
                <Field label="HEIGHT (M)">
                  <Input
                    type="number"
                    value={it.height_m}
                    disabled={!w}
                    onChange={(e: any) => up({ height_m: e.target.value })}
                  />
                </Field>
                <Field label="MAX STACK">
                  <Input
                    type="number"
                    value={it.max_stack}
                    disabled={!w || !it.stackable}
                    onChange={(e: any) => up({ max_stack: e.target.value })}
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
                    onChange={(e: any) => up({ export_control_class: e.target.value.toUpperCase() })}
                  />
                </Field>
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <Check
                    label="DUAL-USE ITEM"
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

          {!it.is_service && (
            <Section
              title="PACKS & CARTONS"
              sub="ITEM.ITEM_PACK · BARCODE AND SIZE OF EACH PACK"
              right={
                w && (
                  <Btn
                    small
                    onClick={() =>
                      setPacks(c => [
                        ...c,
                        {
                          pack_code: '',
                          qty_in_base: '',
                          is_purchase: false,
                          barcode: '',
                          length_m: '',
                          width_m: '',
                          height_m: '',
                          gross_weight_kg: '',
                          stackable: true,
                          max_stack: '',
                        },
                      ])
                    }
                  >
                    + ADD
                  </Btn>
                )
              }
            >
              {packs.length === 0 ? (
                <div style={lab}>NONE</div>
              ) : (
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead>
                    <tr>
                      <Th>PACK</Th>
                      <Th>{`QTY IN ${i.base_uom || 'BASE UNIT'}`}</Th>
                      <Th>BARCODE (GTIN)</Th>
                      <Th>LENGTH (M)</Th>
                      <Th>WIDTH (M)</Th>
                      <Th>HEIGHT (M)</Th>
                      <Th>GROSS KG</Th>
                      <Th>PURCHASE PACK</Th>
                      <Th>STACKABLE</Th>
                      <Th>MAX STACK</Th>
                      <Th></Th>
                    </tr>
                  </thead>
                  <tbody>
                    {packs.map((k, n) => (
                      <tr key={n}>
                        <Td>
                          <Input
                            value={k.pack_code}
                            disabled={!w}
                            placeholder="CTN"
                            style={{ width: 90 }}
                            onChange={(e: any) =>
                              upPack(n, {
                                pack_code: e.target.value
                                  .toUpperCase()
                                  .replace(/[^A-Z0-9_-]/g, '')
                                  .slice(0, 20),
                              })
                            }
                          />
                        </Td>
                        <Td>
                          <Input
                            type="number"
                            value={k.qty_in_base}
                            disabled={!w}
                            style={{ width: 90 }}
                            onChange={(e: any) => upPack(n, { qty_in_base: e.target.value })}
                          />
                        </Td>
                        <Td>
                          <Input
                            value={k.barcode}
                            disabled={!w}
                            style={{ width: 150 }}
                            onChange={(e: any) => upPack(n, { barcode: e.target.value.replace(/\s/g, '') })}
                          />
                        </Td>
                        <Td>
                          <Input
                            type="number"
                            value={k.length_m}
                            disabled={!w}
                            style={{ width: 80 }}
                            onChange={(e: any) => upPack(n, { length_m: e.target.value })}
                          />
                        </Td>
                        <Td>
                          <Input
                            type="number"
                            value={k.width_m}
                            disabled={!w}
                            style={{ width: 80 }}
                            onChange={(e: any) => upPack(n, { width_m: e.target.value })}
                          />
                        </Td>
                        <Td>
                          <Input
                            type="number"
                            value={k.height_m}
                            disabled={!w}
                            style={{ width: 80 }}
                            onChange={(e: any) => upPack(n, { height_m: e.target.value })}
                          />
                        </Td>
                        <Td>
                          <Input
                            type="number"
                            value={k.gross_weight_kg}
                            disabled={!w}
                            style={{ width: 80 }}
                            onChange={(e: any) => upPack(n, { gross_weight_kg: e.target.value })}
                          />
                        </Td>
                        <Td>
                          <Check
                            label=""
                            checked={!!k.is_purchase}
                            disabled={!w}
                            onChange={v => upPack(n, { is_purchase: v })}
                          />
                        </Td>
                        <Td>
                          <Check
                            label=""
                            checked={!!k.stackable}
                            disabled={!w}
                            onChange={v => upPack(n, v ? { stackable: true } : { stackable: false, max_stack: '' })}
                          />
                        </Td>
                        <Td>
                          <Input
                            type="number"
                            value={k.max_stack}
                            disabled={!w || !k.stackable}
                            style={{ width: 70 }}
                            onChange={(e: any) => upPack(n, { max_stack: e.target.value })}
                          />
                        </Td>
                        <Td>
                          {w && (
                            <Btn
                              small
                              variant="ghost"
                              color="#FB7185"
                              onClick={() => setPacks(v => v.filter((_, j) => j !== n))}
                            >
                              REMOVE
                            </Btn>
                          )}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Section>
          )}

          {!it.is_service && (
            <Section
              title="MANUFACTURING"
              sub="ITEM.ITEM_MANFACTURE"
              right={<Check label="USE" checked={!!mf} disabled={!w} onChange={v => setMf(v ? {} : null)} />}
            >
              {!mf ? (
                <div style={lab}>NOT USED FOR THIS ITEM</div>
              ) : (
                <div style={grid(3)}>
                  {num('SHELF LIFE (DAYS)', mf, setMf as any, 'shelf_life_days')}
                  {num('MIN. LIFE LEFT AT DISPATCH (DAYS)', mf, setMf as any, 'min_remaining_life_days')}
                  <Field label="ROUTING">
                    <Select
                      value={s(mf.routing_code)}
                      style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                      onChange={(v: string) => setMf(x => ({ ...x, routing_code: v }))}
                      options={rtOpts}
                    />
                  </Field>
                  {num('PRODUCTION LEAD TIME (DAYS)', mf, setMf as any, 'production_lead_days')}
                  {num('MIN. BATCH QTY', mf, setMf as any, 'min_batch_qty')}
                  {num('BATCH MULTIPLE', mf, setMf as any, 'batch_multiple')}
                </div>
              )}
            </Section>
          )}

          {!it.is_service && (
            <Section
              title="TRADING & STOCK LEVELS"
              sub="ITEM.ITEM_TRADE"
              right={<Check label="USE" checked={!!tr} disabled={!w} onChange={v => setTr(v ? {} : null)} />}
            >
              {!tr ? (
                <div style={lab}>NOT USED FOR THIS ITEM</div>
              ) : (
                <div style={grid(4)}>
                  {num('REORDER POINT', tr, setTr as any, 'reorder_point')}
                  {num('REORDER QTY', tr, setTr as any, 'reorder_qty')}
                  {num('MIN QTY', tr, setTr as any, 'min_qty')}
                  {num('MAX QTY', tr, setTr as any, 'max_qty')}
                  {num('SAFETY STOCK', tr, setTr as any, 'safety_stock')}
                  {num('LEAD TIME (DAYS)', tr, setTr as any, 'lead_time_days')}
                  <Field label="DEFAULT BIN">
                    <Input
                      value={s(tr.default_bin)}
                      disabled={!w}
                      onChange={(e: any) => setTr(x => ({ ...x, default_bin: e.target.value }))}
                    />
                  </Field>
                  <Field label="DEFAULT PRICE LIST">
                    <Select
                      value={s(tr.default_price_list)}
                      style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                      onChange={(v: string) => setTr(x => ({ ...x, default_price_list: v }))}
                      options={plOpts}
                    />
                  </Field>
                </div>
              )}
            </Section>
          )}

          <Section
            title="SERVICE"
            sub="ITEM.ITEM_SERVICE"
            right={
              <Check
                label="USE"
                checked={!!sv}
                disabled={!w}
                onChange={v => setSv(v ? { billing_basis: 'FIXED', is_subscription: false } : null)}
              />
            }
          >
            {!sv ? (
              <div style={lab}>NOT USED FOR THIS ITEM</div>
            ) : (
              <div style={grid(4)}>
                <Field label="SERVICE CODE (MASTER DATA)">
                  <Select
                    value={sv.svc_row_key ? `${s(sv.svc_tenant_id)}|${s(sv.svc_row_key)}` : ''}
                    style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                    onChange={(v: string) => {
                      const [t, r] = v ? v.split('|') : ['', '']
                      setSv(x => ({ ...x, svc_tenant_id: t, svc_row_key: r }))
                    }}
                    options={svcOpts}
                  />
                </Field>
                <Field label="BILLING BASIS">
                  <Select
                    value={s(sv.billing_basis) || 'FIXED'}
                    style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                    onChange={(v: string) => setSv(x => ({ ...x, billing_basis: v }))}
                    options={opt(BILLING, BILLING_LABEL)}
                  />
                </Field>
                <Field label="DEFAULT DURATION">
                  <Input
                    type="number"
                    value={s(sv.default_duration)}
                    disabled={!w}
                    onChange={(e: any) =>
                      setSv(x => ({
                        ...x,
                        default_duration: e.target.value,
                        duration_unit: e.target.value ? x?.duration_unit || 'HOUR' : '',
                      }))
                    }
                  />
                </Field>
                <Field label="DURATION UNIT">
                  <Select
                    value={s(sv.duration_unit)}
                    style={!w || !sv.default_duration ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                    onChange={(v: string) => setSv(x => ({ ...x, duration_unit: v }))}
                    options={[{ value: '', label: '—' }, ...opt(DUR_UNITS)]}
                  />
                </Field>
                <Field label="BILLING PERIOD">
                  <Select
                    value={s(sv.billing_period)}
                    style={!w || !sv.is_subscription ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                    onChange={(v: string) => setSv(x => ({ ...x, billing_period: v }))}
                    options={[{ value: '', label: '—' }, ...opt(PERIODS)]}
                  />
                </Field>
                <Field label="REVENUE ACCOUNT">
                  <Input
                    value={s(sv.revenue_account)}
                    disabled={!w}
                    onChange={(e: any) => setSv(x => ({ ...x, revenue_account: e.target.value }))}
                  />
                </Field>
                <Field label="EXPENSE ACCOUNT">
                  <Input
                    value={s(sv.expense_account)}
                    disabled={!w}
                    onChange={(e: any) => setSv(x => ({ ...x, expense_account: e.target.value }))}
                  />
                </Field>
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <Check
                    label="SUBSCRIPTION (BILLED EVERY PERIOD)"
                    checked={!!sv.is_subscription}
                    disabled={!w}
                    onChange={v =>
                      setSv(x => ({ ...x, is_subscription: v, billing_period: v ? x?.billing_period || 'MONTH' : '' }))
                    }
                  />
                </div>
              </div>
            )}
          </Section>

          <Section
            title="CUSTOMER ITEM CODES"
            sub="ITEM.ITEM_CUSTOMER"
            right={
              w && (
                <Btn
                  small
                  onClick={() => setCust(c => [...c, { partner_uid: '', name: '', code: '', description: '' }])}
                >
                  + ADD
                </Btn>
              )
            }
          >
            {cust.length === 0 ? (
              <div style={lab}>NONE</div>
            ) : (
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead>
                  <tr>
                    <Th>CUSTOMER</Th>
                    <Th>THEIR ITEM CODE</Th>
                    <Th>THEIR DESCRIPTION</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {cust.map((c, k) => (
                    <tr key={k}>
                      <Td style={{ width: 320 }}>
                        <Search
                          rpc="fn_itemx_partner_search"
                          supabase={supabase}
                          tenant={tenant}
                          value={c.name || c.partner_uid}
                          disabled={!w}
                          onPick={h =>
                            setCust(xs => xs.map((x, j) => (j === k ? { ...x, partner_uid: h.uid, name: h.name } : x)))
                          }
                          placeholder="Search customer…"
                          keyOf={h => h.uid}
                          render={h => (
                            <>
                              <span style={{ fontFamily: exo, color: C.text, fontSize: 12, flex: 1 }}>{h.name}</span>
                              <span style={lab}>{h.uid}</span>
                            </>
                          )}
                        />
                      </Td>
                      <Td>
                        <Input
                          value={c.code}
                          disabled={!w}
                          onChange={(e: any) =>
                            setCust(xs => xs.map((x, j) => (j === k ? { ...x, code: e.target.value } : x)))
                          }
                        />
                      </Td>
                      <Td>
                        <Input
                          value={c.description}
                          disabled={!w}
                          onChange={(e: any) =>
                            setCust(xs => xs.map((x, j) => (j === k ? { ...x, description: e.target.value } : x)))
                          }
                        />
                      </Td>
                      <Td>
                        {w && (
                          <Btn
                            small
                            variant="ghost"
                            color="#FB7185"
                            onClick={() => setCust(xs => xs.filter((_, j) => j !== k))}
                          >
                            REMOVE
                          </Btn>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>

          <Section
            title="SUBSTITUTE ITEMS"
            sub="ITEMS THAT CAN REPLACE THIS ONE"
            right={
              w && (
                <Btn
                  small
                  onClick={() =>
                    setSubs(c => [
                      ...c,
                      {
                        code: '',
                        name: '',
                        priority: String(c.length + 1),
                        ratio: '1',
                        from: todayIso(),
                        to: '',
                        note: '',
                      },
                    ])
                  }
                >
                  + ADD
                </Btn>
              )
            }
          >
            {subs.length === 0 ? (
              <div style={lab}>NONE</div>
            ) : (
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead>
                  <tr>
                    <Th>SUBSTITUTE</Th>
                    <Th>PRIORITY</Th>
                    <Th>QTY PER 1</Th>
                    <Th>FROM</Th>
                    <Th>TO</Th>
                    <Th>NOTE</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {subs.map((c, k) => (
                    <tr key={k}>
                      <Td style={{ width: 280 }}>
                        <Search
                          rpc="fn_itemx_item_search"
                          supabase={supabase}
                          tenant={tenant}
                          value={c.code}
                          disabled={!w}
                          onPick={h =>
                            setSubs(xs => xs.map((x, j) => (j === k ? { ...x, code: h.code, name: h.name } : x)))
                          }
                          keyOf={h => h.code}
                          render={h => (
                            <>
                              <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.code}</span>
                              <span style={{ fontFamily: exo, color: C.sec, fontSize: 12, flex: 1 }}>{h.name}</span>
                            </>
                          )}
                        />
                      </Td>
                      {(['priority', 'ratio'] as const).map(f => (
                        <Td key={f} style={{ width: 90 }}>
                          <Input
                            type="number"
                            value={c[f]}
                            disabled={!w}
                            onChange={(e: any) =>
                              setSubs(xs => xs.map((x, j) => (j === k ? { ...x, [f]: e.target.value } : x)))
                            }
                          />
                        </Td>
                      ))}
                      {(['from', 'to'] as const).map(f => (
                        <Td key={f} style={{ width: 150 }}>
                          <Input
                            type="date"
                            value={c[f]}
                            disabled={!w}
                            onChange={(e: any) =>
                              setSubs(xs => xs.map((x, j) => (j === k ? { ...x, [f]: e.target.value } : x)))
                            }
                          />
                        </Td>
                      ))}
                      <Td>
                        <Input
                          value={c.note}
                          disabled={!w}
                          onChange={(e: any) =>
                            setSubs(xs => xs.map((x, j) => (j === k ? { ...x, note: e.target.value } : x)))
                          }
                        />
                      </Td>
                      <Td>
                        {w && (
                          <Btn
                            small
                            variant="ghost"
                            color="#FB7185"
                            onClick={() => setSubs(xs => xs.filter((_, j) => j !== k))}
                          >
                            REMOVE
                          </Btn>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {(d.substitute_for || []).length > 0 && (
              <div style={{ ...lab, marginTop: 8 }}>
                THIS ITEM CAN REPLACE ·{' '}
                <span style={{ color: C.text }}>{(d.substitute_for as string[]).join(', ')}</span>
              </div>
            )}
          </Section>

          <div style={grid(2)}>
            <Section title="SALES PRICES" sub="EDIT ON THE SALES PRICES TAB">
              {(d.prices || []).length === 0 ? (
                <div style={lab}>NO PRICES</div>
              ) : (
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead>
                    <tr>
                      <Th>LIST</Th>
                      <Th>CUSTOMER</Th>
                      <Th>FROM QTY</Th>
                      <Th>PRICE</Th>
                      <Th>FROM</Th>
                      <Th>TO</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {(d.prices as Any[]).map(x => (
                      <tr key={x.id}>
                        <Td style={{ fontFamily: mono }}>{x.list}</Td>
                        <Td style={{ fontFamily: exo }}>{x.partner_uid ? x.partner_name : 'All customers'}</Td>
                        <Td style={{ fontFamily: mono }}>{fmt(x.min_qty)}</Td>
                        <Td style={{ fontFamily: mono, color: C.text }}>
                          {fmt(x.price)} {x.currency}
                          {Number(x.per_qty) !== 1 ? ` / ${fmt(x.per_qty)}` : ''}
                        </Td>
                        <Td style={{ fontFamily: mono }}>{x.from}</Td>
                        <Td style={{ fontFamily: mono }}>{x.to || '—'}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Section>
            <Section title="STOCK ON HAND" sub={`${i.base_uom || ''}`}>
              {(d.stock || []).length === 0 ? (
                <div style={lab}>NO STOCK</div>
              ) : (
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead>
                    <tr>
                      <Th>SITE</Th>
                      <Th>BIN</Th>
                      <Th>LOT</Th>
                      <Th>ON HAND</Th>
                      <Th>LAST MOVE</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {(d.stock as Any[]).map((x, k) => (
                      <tr key={k}>
                        <Td style={{ fontFamily: mono }}>{x.site_code}</Td>
                        <Td style={{ fontFamily: mono }}>{x.bin_code || '—'}</Td>
                        <Td style={{ fontFamily: mono }}>{x.lot_no || '—'}</Td>
                        <Td style={{ fontFamily: mono, color: C.text }}>{fmt(x.qty_on_hand)}</Td>
                        <Td style={{ fontFamily: mono }}>
                          {x.last_move_at ? new Date(x.last_move_at).toLocaleDateString() : ''}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Section>
          </div>

          <FilesSection
            d={d}
            meta={meta}
            supabase={supabase}
            tenant={tenant}
            flash={flash}
            code={code}
            onChanged={() => load(code)}
          />
        </>
      )}
    </div>
  )
}

export function FilesSection({
  d,
  meta,
  supabase,
  tenant,
  flash,
  code,
  onChanged,
}: {
  d: Any
  meta: Any
  supabase: any
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  code: string
  onChanged: () => void
}) {
  const [kind, setKind] = useState('PHOTO')
  const [busy, setBusy] = useState(false)
  const w = !!meta.can_write
  async function upload(f: File) {
    setBusy(true)
    const path = `${meta.tenant_id}/items/${code}/${Date.now()}_${f.name.replace(/[^A-Za-z0-9._-]/g, '_')}`
    const { error: e1 } = await supabase.storage.from('documents').upload(path, f, { contentType: f.type || undefined })
    if (e1) {
      setBusy(false)
      return flash(errMsg(e1), false)
    }
    const { error } = await supabase.rpc('fn_itemx_file_add', {
      p_tenant: tenant,
      p_item: code,
      p_file: {
        kind,
        file_name: f.name,
        storage_path: path,
        mime_type: f.type,
        size_bytes: f.size,
        is_primary: kind === 'PHOTO' && !(d.files || []).some((x: Any) => x.is_primary),
      },
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('File added')
    onChanged()
  }
  async function open(x: Any) {
    const { data, error } = await supabase.storage.from('documents').createSignedUrl(x.storage_path, 300)
    if (error) return flash(errMsg(error), false)
    window.open(data.signedUrl, '_blank')
  }
  async function remove(x: Any) {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_file_remove', { p_tenant: tenant, p_id: x.id })
    if (!error) await supabase.storage.from('documents').remove([x.storage_path])
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('File removed')
    onChanged()
  }
  return (
    <Section
      title="FILES"
      sub="PHOTOS, DATASHEETS, MSDS"
      right={
        w && (
          <>
            <Select
              value={kind}
              onChange={(v: string) => setKind(v)}
              style={{ width: 160 }}
              options={opt(FILE_KINDS)}
            />
            <label style={{ fontFamily: mono, fontSize: 12, color: '#38BDF8', cursor: 'pointer' }}>
              {busy ? 'UPLOADING…' : '+ UPLOAD'}
              <input
                type="file"
                style={{ display: 'none' }}
                disabled={busy}
                onChange={e => {
                  const f = e.target.files?.[0]
                  if (f) upload(f)
                  e.target.value = ''
                }}
              />
            </label>
          </>
        )
      }
    >
      {(d.files || []).length === 0 ? (
        <div style={lab}>NO FILES</div>
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>KIND</Th>
              <Th>FILE</Th>
              <Th>SIZE</Th>
              <Th>ADDED</Th>
              <Th>BY</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {(d.files as Any[]).map(x => (
              <tr key={x.id}>
                <Td>
                  <Badge color={x.is_primary ? '#22C55E' : C.muted}>{x.file_kind}</Badge>
                </Td>
                <Td>
                  <span onClick={() => open(x)} style={{ fontFamily: exo, color: '#38BDF8', cursor: 'pointer' }}>
                    {x.file_name}
                  </span>
                </Td>
                <Td style={{ fontFamily: mono }}>
                  {x.size_bytes ? `${Math.ceil(Number(x.size_bytes) / 1024)} KB` : ''}
                </Td>
                <Td style={{ fontFamily: mono }}>{new Date(x.uploaded_at).toLocaleDateString()}</Td>
                <Td style={{ fontFamily: mono }}>{x.uploaded_by}</Td>
                <Td>
                  {w && (
                    <Btn small variant="ghost" color="#FB7185" disabled={busy} onClick={() => remove(x)}>
                      REMOVE
                    </Btn>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}
