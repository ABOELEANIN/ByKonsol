// Item setup: DETAILS tab (goods_services.goods_services + side tables) and the item files section.
import { itemxGet, itemxSave } from '../../data/items'
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { Field, Input, errMsg } from '@/shared/ui/kit'
import { type Any, asRow, s, type P } from './shared'

/** Is there a line with something typed in it, that lacks one of the fields it cannot do without? */
const unfinished = (rows: Any[], ...fields: string[]) =>
  rows.some(r => fields.some(f => !r[f]) && Object.values(r).some(v => typeof v === 'string' && v.trim()))

/** The good or service as the fields of the screen hold it */
const itemOf = (i: Any, x: Any) =>
  ({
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
  }) as Any
/** Every value as text, so that a field can show it */
const textOf = (o?: Any | null) =>
  o ? asRow(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'boolean' ? v : s(v)]))) : null
const customerOf = (c: Any) =>
  ({
    partner_uid: c.partner_uid,
    name: s(c.name),
    code: s(c.code),
    description: s(c.description),
  }) as Any
const substituteOf = (c: Any) =>
  ({
    code: c.code,
    name: s(c.name),
    priority: s(c.priority),
    ratio: s(c.ratio),
    from: s(c.from),
    to: s(c.to),
    note: s(c.note),
  }) as Any
const packOf = (k: Any) =>
  ({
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
  }) as Any

/** The lines that say something, as the database takes them */
const finished = (cust: Any[], subs: Any[], packs: Any[]) => ({
  customers: cust
    .filter(c => c.partner_uid)
    .map(c => ({ partner_uid: c.partner_uid, code: c.code, description: c.description })),
  substitutes: subs
    .filter(c => c.code)
    .map(c => ({ code: c.code, priority: c.priority, ratio: c.ratio, from: c.from, to: c.to, note: c.note })),
  packs: packs.filter(k => k.pack_code && k.qty_in_base),
})

const NONE = { value: '', label: '—' }
/** What can be picked in the lists of this tab */
function optionsOf(meta: P['meta']) {
  const taxOpts = [
    NONE,
    ...((meta.tax_codes || []) as Any[])
      .filter(t => t.active)
      .map(t => ({ value: t.tax_code, label: `${t.tax_code} · ${t.name_en}` })),
  ]
  const catOpts = [
    NONE,
    ...((meta.categories || []) as Any[])
      .filter(c => c.active)
      .map(c => ({ value: c.code, label: `${c.code} · ${c.name}` })),
  ]
  const plOpts = [
    NONE,
    ...((meta.price_lists || []) as Any[]).map(c => ({ value: c.code, label: `${c.code} · ${c.currency}` })),
  ]
  const ctyOpts = [
    NONE,
    ...((meta.countries || []) as Any[]).map(c => ({ value: c.code, label: `${c.code} · ${c.name}` })),
  ]
  const svcOpts = [
    NONE,
    ...((meta.services || []) as Any[]).map(c => ({
      value: `${c.tenant_id}|${c.row_key}`,
      label: `${c.code} · ${c.name}${c.unit ? ' · ' + c.unit : ''}`,
    })),
  ]
  const rtOpts = [
    NONE,
    ...((meta.routings || []) as Any[]).map(c => ({ value: c.code, label: `${c.code} · ${c.name}` })),
  ]
  return { taxOpts, catOpts, plOpts, ctyOpts, svcOpts, rtOpts }
}

export function useDetailsTab({ meta, supabase, tenant, flash, initialItem }: P & { initialItem?: string }) {
  const [code, setCode] = useState(s(initialItem).toUpperCase())
  const [d, setD] = useState<Any | null>(null)
  const [failed, setFailed] = useState('')
  const [it, setIt] = useState<Any>({} as Any)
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
    const i = x.item || ({} as Any)
    setIt(itemOf(i, x))
    setMf(textOf(x.manfacture))
    setTr(textOf(x.trade))
    setSv(textOf(x.service))
    setCust(((x.customers || []) as Any[]).map(customerOf))
    setSubs(((x.substitutes || []) as Any[]).map(substituteOf))
    setPacks(((x.packs || []) as Any[]).map(packOf))
  }
  // the good or service that is open: a late answer for another one is not shown under its name
  const opened = useRef('')
  const ask = useCallback(
    async (c: string) => {
      const { data, error } = await itemxGet(supabase, { p_tenant: tenant, p_item: c })
      if (opened.current !== c) return null
      setFailed(error ? errMsg(error) : '')
      if (error) flashRef.current(errMsg(error), false)
      return error ? null : (data as Any)
    },
    [supabase, tenant],
  )
  const read = useCallback(() => {
    opened.current = code
    setFailed('')
    setD(null) // until the answer is there, nothing of the one before can be saved under this code
    if (code) ask(code).then(x => x && apply(x))
  }, [code, ask])
  useEffect(read, [read])
  /** Shows the files again after one was added or removed. What is typed in the other fields stays. */
  const reloadFiles = () => ask(code).then(x => x && setD(x))

  const up = (x: Partial<Any>) => setIt(v => ({ ...v, ...x }))
  const typed = useRef('')
  typed.current = JSON.stringify([it, mf, tr, sv, cust, subs, packs])
  async function save() {
    if (busy) return
    // a half-filled line is not left out in silence, and a pack that lost its quantity is not removed
    if (unfinished(packs, 'pack_code', 'qty_in_base') || unfinished(subs, 'code') || unfinished(cust, 'partner_uid'))
      return flash('A line is not finished: fill it in or remove it', false)
    const sent = typed.current
    setBusy(true)
    const { manufacturer_name, ...item } = it
    const { data, error } = await itemxSave(supabase, {
      p_tenant: tenant,
      p_item: code,
      p_data: {
        item,
        manfacture: mf,
        trade: tr,
        service: sv,
        ...finished(cust, subs, packs),
      },
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    if (opened.current === code) {
      if (typed.current === sent) apply(data as Any)
      else setD(data as Any) // something was typed while it was being saved: it stays
    }
    flash('Goods/service details saved')
  }

  const i = d?.item || ({} as Any)
  const kind = s(d?.type_kind)
  const upPack = (n: number, x: Partial<Any>) => setPacks(v => v.map((k, j) => (j === n ? { ...k, ...x } : k)))
  const num = (label: string, o: Any | null, set: Dispatch<SetStateAction<Any | null>>, k: string, dis?: boolean) => (
    <Field label={label}>
      <Input
        type="number"
        value={s(o?.[k])}
        disabled={!w || dis || !o}
        onChange={e => set(v => asRow({ ...v, [k]: e.target.value }))}
      />
    </Field>
  )

  return {
    meta,
    supabase,
    tenant,
    flash,
    code,
    setCode,
    failed,
    read,
    d,
    it,
    mf,
    setMf,
    tr,
    setTr,
    sv,
    setSv,
    cust,
    setCust,
    subs,
    setSubs,
    packs,
    setPacks,
    busy,
    w,
    reloadFiles,
    up,
    save,
    i,
    kind,
    ...optionsOf(meta),
    upPack,
    num,
  }
}
export type DetailsM = ReturnType<typeof useDetailsTab>
