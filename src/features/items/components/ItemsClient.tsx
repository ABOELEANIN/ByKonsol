'use client'

import type { Db } from '@/infra/supabase/types'
import { itemDisplayName } from '@/shared/lib/itemName'
import CompanyColumnsButton from '@/features/master-data/companyColumns'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/infra/supabase/client'
import { hsSearch, itemMeta, itemSave, itemsPage } from '../data/items'
import {
  Badge,
  Btn,
  C,
  Drawer,
  Empty,
  Field,
  Input,
  PageHeader,
  Panel,
  Select,
  Td,
  Th,
  errMsg,
  exo,
  mono,
  useToast,
} from '@/shared/ui/kit'

// Items screen on the new data layer (schema item, through fn_items_page / fn_item_meta / fn_item_save).
// Every save is copied back to Master Data (mdx_rows ITM) by the database, so older screens keep working.

/** One item, item type or totals row as the items list reads it. Fields are typed as the screen reads them; a record of one kind leaves the others empty. */
type ItemRow = {
  approved_at: string
  attrs: Record<string, unknown> | null
  barcode: string
  base_uom: string
  company_name: string
  company_uid: string
  created_at: string
  description: string
  description_ar: string
  gross_weight_kg: number | string
  hs_code: string
  hs_desc: string
  is_manufacturable: boolean
  is_purchasable: boolean
  is_sellable: boolean
  item_code: string
  legacy: Record<string, string> | null
  net_weight_kg: number | string
  rows: ItemRow[]
  status: string
  tenant_id: string
  total: number | string
  type_code: string
  type_name: string
  volume_m3: number | string
  /** columns the screen reads by name, such as custom attributes */
  [key: string]: unknown
}
type Any = ItemRow

interface Meta {
  company_uid: string | null
  tenant_id: string | null
  company_name: string | null
  can_write: boolean
  types: { code: string; name: string; name_ar: string; kind: string }[]
  uoms: { code: string; name: string; class: string }[]
  columns: { key: string; label: string; type: string; options: unknown; required: boolean }[]
  companies: { tenant_id: string; company_uid: string; name: string; items: number }[] | null
}
const PAGE = 100
const STATUS_COLOR: Record<string, string> = {
  DRAFT: '#94A3B8',
  PENDING_APPROVAL: '#FBBF24',
  ACTIVE: '#22C55E',
  PHASE_OUT: '#F97316',
  OBSOLETE: '#FB7185',
}
const NEXT_STATUS: Record<string, string[]> = {
  DRAFT: ['DRAFT', 'PENDING_APPROVAL'],
  PENDING_APPROVAL: ['PENDING_APPROVAL', 'DRAFT', 'ACTIVE'],
  ACTIVE: ['ACTIVE', 'PHASE_OUT', 'OBSOLETE'],
  PHASE_OUT: ['PHASE_OUT', 'ACTIVE', 'OBSOLETE'],
  OBSOLETE: ['OBSOLETE'],
}
// Master Data fields that are not (yet) part of the new item record: kept on the old row and edited here
const LEGACY = [
  'MC1_CODE',
  'MC2_CODE',
  'MC3_CODE',
  'MC4_CODE',
  'HS_STATUS',
  'CBM_PER_UOM',
  'ORIGIN_CNT',
  'DEFAULT_VND',
  'INV_CATEGORY',
  'INV_CATEGORY_NAME',
  'PUR_CATEGORY',
  'PUR_SUB_CATEGORY',
  'SALES_CATEGORY',
  'SALES_CATEGORIES',
  'CATALOG',
  'BRAND',
  'FAMILY',
  'SUB_FAMILY',
  'UOM_WHY',
]
const s = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const lab = { fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.04em' } as const

const NONE_MATCH = 'NO GOODS & SERVICES MATCH'
const NONE_YET = 'NO GOODS & SERVICES YET'
const READ_ONLY = 'READ ONLY · ONLY YOUR LOGISTICS MANAGER CAN CHANGE GOODS & SERVICES'

export default function ItemsClient({
  isPlatformAdmin,
  initialQ,
  initialCompany,
}: {
  isPlatformAdmin: boolean
  initialQ?: string
  initialCompany?: string
}) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node: toast } = useToast()
  const flashRef = useRef(flash)
  flashRef.current = flash
  const [company, setCompany] = useState<string>(initialCompany || '')
  const [meta, setMeta] = useState<Meta | null>(null)
  const [q, setQ] = useState(initialQ || '')
  const [qx, setQx] = useState(initialQ || '')
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [offset, setOffset] = useState(0)
  const [rows, setRows] = useState<Any[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [edit, setEdit] = useState<{ row: Any | null; meta: Meta } | null>(null)
  const metaCache = useRef<Record<string, Meta>>({})

  const allView = isPlatformAdmin && !company
  const tenantArg = company || null

  const loadMeta = useCallback(
    async (tenant: string | null): Promise<Meta | null> => {
      const k = tenant || '_'
      if (metaCache.current[k]) return metaCache.current[k]
      const { data, error } = await itemMeta(supabase, { p_tenant: tenant })
      if (error) {
        flashRef.current(errMsg(error), false)
        return null
      }
      metaCache.current[k] = data as Meta
      return data as Meta
    },
    [supabase],
  )

  useEffect(() => {
    loadMeta(tenantArg).then(m => m && setMeta(m))
  }, [tenantArg, loadMeta])
  useEffect(() => {
    const t = setTimeout(() => {
      setQx(q)
      setOffset(0)
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await itemsPage(supabase, {
      p_tenant: tenantArg,
      p_q: qx || null,
      p_type: type || null,
      p_status: status || null,
      p_offset: offset,
      p_limit: PAGE,
    })
    setLoading(false)
    if (error) {
      flashRef.current(errMsg(error), false)
      return
    }
    setRows(((data as Any)?.rows || []) as Any[])
    setTotal(Number((data as Any)?.total || 0))
  }, [supabase, tenantArg, qx, type, status, offset])
  useEffect(() => {
    load()
  }, [load])

  const companies = meta?.companies || []
  const cols = allView ? [] : meta?.columns || []
  const canAdd = !!meta?.can_write && !allView

  async function open(row: Any | null) {
    const m = row ? await loadMeta(isPlatformAdmin ? row.tenant_id : tenantArg) : meta
    if (m) setEdit({ row, meta: m })
  }

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {toast}
      <PageHeader
        kicker={(allView ? 'ALL ORGANIZATIONS' : meta?.company_name || '').toUpperCase()}
        title="GOODS & SERVICES"
        sub="GOODS & SERVICES MASTER · CODE, TYPE, UNIT, HS CODE, WEIGHT AND YOUR ORGANIZATION'S COLUMNS"
        right={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {isPlatformAdmin && (
              <Select
                value={company}
                onChange={(v: string) => {
                  setCompany(v)
                  setOffset(0)
                  setType('')
                }}
                style={{ width: 240 }}
                options={[
                  { value: '', label: 'All organizations' },
                  ...companies.map(c => ({ value: c.tenant_id, label: `${c.name} (${c.items})` })),
                ]}
              />
            )}
            <Link
              href="/admin/goods&services?view=classes"
              style={{ fontFamily: mono, fontSize: 12, color: C.sec, textDecoration: 'none', letterSpacing: '0.03em' }}
            >
              CLASSIFICATIONS &amp; UNITS →
            </Link>
            <Link
              href="/admin/goods&services/recipes"
              style={{
                fontFamily: mono,
                fontSize: 12,
                color: '#22C55E',
                textDecoration: 'none',
                letterSpacing: '0.03em',
              }}
            >
              BILL OF MATERIAL &amp; GOODS/SERVICE TYPES →
            </Link>
            <Link
              href="/admin/goods&services/setup"
              style={{
                fontFamily: mono,
                fontSize: 12,
                color: '#38BDF8',
                textDecoration: 'none',
                letterSpacing: '0.03em',
              }}
            >
              GOODS &amp; SERVICES SETUP, PRICES &amp; STOCK →
            </Link>
            {!isPlatformAdmin && meta?.can_write && (
              <CompanyColumnsButton
                code="ITM"
                onChanged={() => {
                  metaCache.current = {}
                  loadMeta(tenantArg).then(m => m && setMeta(m))
                }}
              />
            )}
            {canAdd && <Btn onClick={() => open(null)}>+ NEW GOODS/SERVICE</Btn>}
          </div>
        }
      />

      <Panel>
        <div
          style={{
            padding: '12px 16px',
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            flexWrap: 'wrap',
            borderBottom: `1px solid ${C.border}`,
          }}
        >
          <Input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Search code, description, barcode or HS…"
            style={{ width: 320 }}
          />
          {!allView && (
            <Select
              value={type}
              onChange={(v: string) => {
                setType(v)
                setOffset(0)
              }}
              style={{ width: 220 }}
              options={[
                { value: '', label: 'All types' },
                ...(meta?.types || []).map(t => ({ value: t.code, label: t.name })),
              ]}
            />
          )}
          <Select
            value={status}
            onChange={(v: string) => {
              setStatus(v)
              setOffset(0)
            }}
            style={{ width: 190 }}
            options={[
              { value: '', label: 'Any status' },
              ...Object.keys(NEXT_STATUS).map(k => ({ value: k, label: k.replace('_', ' ') })),
            ]}
          />
          <span style={{ ...lab, marginLeft: 'auto' }}>
            {loading ? 'LOADING…' : `${total.toLocaleString()} ${total === 1 ? 'GOODS/SERVICE' : 'GOODS & SERVICES'}`}
          </span>
        </div>
        <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 290px)' }}>
          {rows.length === 0 ? (
            <Empty>{loading ? 'LOADING…' : qx || type || status ? NONE_MATCH : NONE_YET}</Empty>
          ) : (
            <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
              <thead style={{ position: 'sticky', top: 0, background: C.surface, zIndex: 1 }}>
                <tr>
                  {allView && <Th>ORGANIZATION</Th>}
                  <Th>CODE</Th>
                  <Th>DESCRIPTION</Th>
                  <Th>TYPE</Th>
                  <Th>UNIT</Th>
                  <Th>HS CODE</Th>
                  <Th>NET KG</Th>
                  <Th>BARCODE</Th>
                  {cols.map(c => (
                    <Th key={c.key}>
                      <span style={{ color: '#6366F1' }} title={`${c.key} · your organization's column`}>
                        {c.label.toUpperCase()}
                      </span>
                    </Th>
                  ))}
                  <Th>STATUS</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr
                    key={r.company_uid + '/' + r.item_code}
                    onClick={() => open(r)}
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'rgba(56,189,248,0.05)')}
                    onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                  >
                    {allView && <Td style={{ whiteSpace: 'nowrap' }}>{r.company_name}</Td>}
                    <Td style={{ fontFamily: mono, color: C.text, whiteSpace: 'nowrap' }}>{r.item_code}</Td>
                    <Td
                      style={{
                        fontFamily: exo,
                        color: C.sec,
                        maxWidth: 380,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {itemDisplayName(r)}
                    </Td>
                    <Td style={{ whiteSpace: 'nowrap' }}>{r.type_name || r.type_code}</Td>
                    <Td style={{ fontFamily: mono }}>{r.base_uom}</Td>
                    <Td style={{ fontFamily: mono, whiteSpace: 'nowrap' }}>
                      <span title={s(r.hs_desc)}>{s(r.hs_code)}</span>
                    </Td>
                    <Td style={{ fontFamily: mono, textAlign: 'right' }}>{s(r.net_weight_kg)}</Td>
                    <Td style={{ fontFamily: mono }}>{s(r.barcode)}</Td>
                    {cols.map(c => (
                      <Td
                        key={c.key}
                        style={{ whiteSpace: 'nowrap', maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis' }}
                      >
                        {fmtAttr(r.attrs?.[c.key])}
                      </Td>
                    ))}
                    <Td>
                      <Badge color={STATUS_COLOR[r.status] || C.muted}>{s(r.status).replace('_', ' ')}</Badge>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {total > PAGE && (
          <div
            style={{
              padding: '10px 16px',
              borderTop: `1px solid ${C.border}`,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              justifyContent: 'flex-end',
            }}
          >
            <span style={lab}>
              {offset + 1}–{Math.min(offset + PAGE, total)} OF {total.toLocaleString()}
            </span>
            <Btn small variant="ghost" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
              ← PREV
            </Btn>
            <Btn small variant="ghost" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>
              NEXT →
            </Btn>
          </div>
        )}
      </Panel>

      {edit && (
        <ItemDrawer
          row={edit.row}
          meta={edit.meta}
          supabase={supabase}
          flash={flash}
          tenant={edit.row ? edit.row.tenant_id : tenantArg}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null)
            load()
          }}
        />
      )}
    </div>
  )
}

function fmtAttr(v: unknown) {
  if (v === true) return 'Yes'
  if (v === false) return 'No'
  return s(v)
}

function ItemDrawer({
  row,
  meta,
  supabase,
  flash,
  tenant,
  onClose,
  onSaved,
}: {
  row: Any | null
  meta: Meta
  supabase: Db
  flash: (m: string, ok?: boolean) => void
  tenant: string | null
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row
  const [f, setF] = useState<Any>(
    () =>
      (row
        ? { ...row, attrs: { ...(row.attrs || {}) } }
        : {
            item_code: '',
            description: '',
            description_ar: '',
            type_code: 'UNSORTED',
            base_uom: 'PCS',
            hs_code: '',
            barcode: '',
            net_weight_kg: '',
            gross_weight_kg: '',
            volume_m3: '',
            is_purchasable: true,
            is_sellable: false,
            is_manufacturable: false,
            attrs: {},
            status: 'ACTIVE',
          }) as Any,
  )
  const [leg, setLeg] = useState<Any>(() => ({ ...(row?.legacy || {}) }) as Any)
  const [legOpen, setLegOpen] = useState(false)
  const [hsQ, setHsQ] = useState('')
  const [hsList, setHsList] = useState<{ code: string; description: string }[]>([])
  const [busy, setBusy] = useState(false)
  const w = meta.can_write
  const frozen = !isNew && row?.status !== 'DRAFT'
  const up = (p: Partial<Any>) => setF(x => ({ ...x, ...p }))
  const setAttr = (k: string, v: unknown) => setF(x => ({ ...x, attrs: { ...x.attrs, [k]: v } }))

  useEffect(() => {
    if (hsQ.trim().length < 3) {
      setHsList([])
      return
    }
    const t = setTimeout(async () => {
      const { data } = await hsSearch(supabase, { p_q: hsQ.trim() })
      setHsList(data || [])
    }, 300)
    return () => clearTimeout(t)
  }, [hsQ, supabase])

  async function save() {
    for (const c of meta.columns) {
      if (c.required && (f.attrs?.[c.key] === undefined || f.attrs?.[c.key] === null || f.attrs?.[c.key] === ''))
        return flash(`${c.label} is required`, false)
    }
    const attrs: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(f.attrs || {})) {
      if (v === '' || v === null || v === undefined) continue
      const c = meta.columns.find(x => x.key === k)
      if (c?.type === 'number') {
        const n = Number(v)
        if (isNaN(n)) return flash(`${c.label} must be a number`, false)
        attrs[k] = n
      } else attrs[k] = v
    }
    const item = {
      item_code: isNew ? s(f.item_code).trim().toUpperCase() : row!.item_code,
      description: f.description,
      description_ar: f.description_ar,
      type_code: f.type_code,
      base_uom: f.base_uom,
      hs_code: f.hs_code,
      barcode: f.barcode,
      net_weight_kg: s(f.net_weight_kg),
      gross_weight_kg: s(f.gross_weight_kg),
      volume_m3: s(f.volume_m3),
      is_purchasable: !!f.is_purchasable,
      is_sellable: !!f.is_sellable,
      is_manufacturable: !!f.is_manufacturable,
      attrs,
      status: f.status,
    }
    const legacy: Record<string, string> = {}
    for (const k of LEGACY) if (s(leg[k]) !== s(row?.legacy?.[k])) legacy[k] = s(leg[k])
    setBusy(true)
    const { error } = await itemSave(supabase, {
      p_tenant: tenant,
      p_item: item,
      p_is_new: isNew,
      p_legacy: Object.keys(legacy).length ? legacy : null,
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(isNew ? `${item.item_code} added` : `${item.item_code} saved`)
    onSaved()
  }

  const typeName = (code: string) => meta.types.find(t => t.code === code)?.name || code
  return (
    <Drawer
      open
      onClose={onClose}
      width={600}
      kicker={`GOODS & SERVICES · ${(meta.company_name || '').toUpperCase()}`}
      title={isNew ? 'New goods/service' : row!.item_code}
      footer={
        <>
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            {w ? 'CANCEL' : 'CLOSE'}
          </Btn>
          {w && (
            <Btn disabled={busy || !s(f.description).trim() || (isNew && !s(f.item_code).trim())} onClick={save}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          )}
        </>
      }
    >
      {!w && <div style={{ ...lab, marginBottom: 10 }}>{READ_ONLY}</div>}
      {isNew && (
        <Field label="GOODS/SERVICE CODE" required>
          <Input
            value={f.item_code}
            onChange={e => up({ item_code: e.target.value.toUpperCase() })}
            placeholder="e.g. RMFBRBRS010"
          />
        </Field>
      )}
      <Field label="DESCRIPTION" required>
        <Input value={s(f.description)} disabled={!w} onChange={e => up({ description: e.target.value })} />
      </Field>
      <Field label="DESCRIPTION (ARABIC)">
        <Input
          value={s(f.description_ar)}
          disabled={!w}
          dir="rtl"
          onChange={e => up({ description_ar: e.target.value })}
        />
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label={frozen ? 'TYPE · FIXED AFTER APPROVAL' : 'TYPE'} required>
          {frozen || !w ? (
            <Input value={typeName(f.type_code)} disabled />
          ) : (
            <Select
              value={f.type_code}
              onChange={(v: string) => up({ type_code: v })}
              options={meta.types.map(t => ({ value: t.code, label: t.name }))}
            />
          )}
        </Field>
        <Field label={frozen ? 'BASE UNIT · FIXED AFTER APPROVAL' : 'BASE UNIT'} required>
          {frozen || !w ? (
            <Input value={f.base_uom} disabled />
          ) : (
            <Select
              value={f.base_uom}
              onChange={(v: string) => up({ base_uom: v })}
              options={meta.uoms.map(u => ({ value: u.code, label: `${u.code} · ${u.name}`, group: u.class }))}
            />
          )}
        </Field>
      </div>
      <Field label="HS CODE">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Input
            value={s(f.hs_code)}
            disabled={!w}
            style={{ width: 170, fontFamily: mono }}
            onChange={e => {
              up({ hs_code: e.target.value })
              setHsQ(e.target.value)
            }}
            placeholder="10 digits"
          />
          {w && (
            <Input
              value={hsQ}
              onChange={e => setHsQ(e.target.value)}
              placeholder="…or search the HS list by words"
              style={{ flex: 1 }}
            />
          )}
        </div>
        {row?.hs_desc && s(f.hs_code) === s(row.hs_code) && (
          <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, marginTop: 4 }}>{row.hs_desc}</div>
        )}
        {hsList.length > 0 && (
          <div
            style={{ border: `1px solid ${C.border}`, borderRadius: 6, marginTop: 6, maxHeight: 180, overflow: 'auto' }}
          >
            {hsList.map(h => (
              <div
                key={h.code}
                onClick={() => {
                  up({ hs_code: h.code })
                  setHsList([])
                  setHsQ('')
                }}
                style={{
                  padding: '6px 10px',
                  cursor: 'pointer',
                  fontFamily: exo,
                  fontSize: 12,
                  color: C.sec,
                  borderBottom: `1px solid ${C.border}`,
                }}
              >
                <span style={{ fontFamily: mono, color: C.text, marginRight: 8 }}>{h.code}</span>
                {h.description}
              </div>
            ))}
          </div>
        )}
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
        <Field label="NET WEIGHT KG">
          <Input
            value={s(f.net_weight_kg)}
            disabled={!w}
            inputMode="decimal"
            onChange={e => up({ net_weight_kg: e.target.value })}
          />
        </Field>
        <Field label="GROSS WEIGHT KG">
          <Input
            value={s(f.gross_weight_kg)}
            disabled={!w}
            inputMode="decimal"
            onChange={e => up({ gross_weight_kg: e.target.value })}
          />
        </Field>
        <Field label="VOLUME M³">
          <Input
            value={s(f.volume_m3)}
            disabled={!w}
            inputMode="decimal"
            onChange={e => up({ volume_m3: e.target.value })}
          />
        </Field>
      </div>
      <Field label="BARCODE">
        <Input value={s(f.barcode)} disabled={!w} onChange={e => up({ barcode: e.target.value })} />
      </Field>
      <div style={{ display: 'flex', gap: 18, margin: '4px 0 12px', flexWrap: 'wrap' }}>
        {(
          [
            ['is_purchasable', 'BOUGHT'],
            ['is_sellable', 'SOLD'],
            ['is_manufacturable', 'MADE IN-HOUSE'],
          ] as const
        ).map(([k, l]) => (
          <label
            key={k}
            style={{ ...lab, display: 'flex', gap: 6, alignItems: 'center', cursor: w ? 'pointer' : 'default' }}
          >
            <input type="checkbox" checked={!!f[k]} disabled={!w} onChange={e => up({ [k]: e.target.checked })} />
            {l}
          </label>
        ))}
      </div>
      <Field label="STATUS">
        {!w ? (
          <Input value={s(f.status)} disabled />
        ) : (
          <Select
            value={f.status}
            onChange={(v: string) => up({ status: v })}
            options={(isNew ? ['ACTIVE', 'DRAFT'] : NEXT_STATUS[row!.status] || [row!.status]).map(k => ({
              value: k,
              label: k.replace('_', ' '),
            }))}
          />
        )}
      </Field>

      {meta.columns.length > 0 && (
        <div style={{ marginTop: 6 }}>
          <div style={{ ...lab, color: '#6366F1', margin: '6px 0' }}>YOUR ORGANIZATION&apos;S COLUMNS</div>
          {meta.columns.map(c => {
            const v = f.attrs?.[c.key]
            return (
              <Field key={c.key} label={c.label.toUpperCase()} required={c.required}>
                {c.type === 'yesno' ? (
                  <Select
                    value={v === true ? 'Y' : v === false ? 'N' : ''}
                    onChange={(x: string) => setAttr(c.key, x === 'Y' ? true : x === 'N' ? false : '')}
                    placeholder="—"
                    options={[
                      { value: 'Y', label: 'Yes' },
                      { value: 'N', label: 'No' },
                    ]}
                  />
                ) : c.type === 'list' && Array.isArray(c.options) ? (
                  <Select
                    value={s(v)}
                    onChange={(x: string) => setAttr(c.key, x)}
                    placeholder="—"
                    options={(c.options as string[]).map(o => ({ value: o, label: o }))}
                  />
                ) : (
                  <Input
                    value={s(v)}
                    disabled={!w}
                    type={c.type === 'date' ? 'date' : 'text'}
                    inputMode={c.type === 'number' ? 'decimal' : undefined}
                    onChange={e => setAttr(c.key, e.target.value)}
                  />
                )}
              </Field>
            )
          })}
        </div>
      )}

      <div style={{ marginTop: 10, borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
        <div onClick={() => setLegOpen(o => !o)} style={{ ...lab, cursor: 'pointer' }}>
          {legOpen ? '▾' : '▸'} OTHER MASTER DATA FIELDS (CLASSES, CATEGORIES, BRAND…)
        </div>
        {legOpen && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px', marginTop: 8 }}>
            {LEGACY.map(k => (
              <Field key={k} label={k}>
                <Input value={s(leg[k])} disabled={!w} onChange={e => setLeg(x => ({ ...x, [k]: e.target.value }))} />
              </Field>
            ))}
          </div>
        )}
      </div>
      {row && (
        <div style={{ ...lab, marginTop: 10 }}>
          {row.company_uid} · ADDED {new Date(row.created_at).toLocaleDateString()}
          {row.approved_at ? ` · APPROVED ${new Date(row.approved_at).toLocaleDateString()}` : ''}
        </div>
      )}
    </Drawer>
  )
}
