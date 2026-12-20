'use client'

import { itemDisplayName } from '@/lib/item-name'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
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
} from '@/components/ui/kit'
import { todayIso } from '@/lib/format'

// Recipes (BOM) and item types (owner 16 Dec 2026). Schema item: recipe, recipe_line, recipe_line_loss, item_type.
// A recipe belongs to one made item; each line points to another item, which can have its own recipe (multi-level BOM).
// A line can carry several losses; they add up (each is a % of the input): needed = qty / (1 - total %).

type Any = Record<string, any>
interface Meta {
  company_uid: string | null
  tenant_id: string | null
  company_name: string | null
  can_write: boolean
  kinds: string[]
  loss_classes: string[]
  types: {
    code: string
    name: string
    name_ar: string
    kind: string
    prefix: string | null
    is_stocked: boolean
    items: number
  }[]
  companies: { tenant_id: string; company_uid: string; name: string; items: number }[] | null
}
const s = (v: any) => (v === null || v === undefined ? '' : String(v))
const lab = { fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.04em' } as const
const STATUS_COLOR: Record<string, string> = { DRAFT: '#94A3B8', APPROVED: '#22C55E', RETIRED: '#FB7185' }
const KIND_COLOR: Record<string, string> = {
  FINISHED: '#22C55E',
  SEMI: '#38BDF8',
  RAW: '#F472B6',
  PACKAGING: '#A3A3A3',
  CONSUMABLE: '#FBBF24',
  SERVICE: '#A78BFA',
  TRADED: '#FB923C',
}
const LOSS_LABEL: Record<string, string> = {
  EVAPORATE: 'Evaporate',
  NON_SALEABLE: 'Non-saleable',
  REUSABLE: 'Reusable',
  SALEABLE: 'Saleable',
}
const num = (v: any) => {
  const n = Number(v)
  return isFinite(n) ? n : 0
}
const fmt = (v: any) => {
  const n = Number(v)
  return isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 4 }) : s(v)
}

export default function RecipesClient({
  isPlatformAdmin,
  initialCompany,
}: {
  isPlatformAdmin: boolean
  initialCompany?: string
}) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node: toast } = useToast()
  const flashRef = useRef(flash)
  flashRef.current = flash
  const [company, setCompany] = useState<string>(initialCompany || '')
  const [meta, setMeta] = useState<Meta | null>(null)
  const [tab, setTab] = useState<'recipes' | 'types'>('recipes')
  const [q, setQ] = useState('')
  const [qx, setQx] = useState('')
  const [list, setList] = useState<Any>({ recipes: [], missing: [], missing_total: 0 })
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState<{ id: number | null; item?: Any } | null>(null)
  const [typeEdit, setTypeEdit] = useState<Any | null>(null)
  const tenant = company || null

  const loadMeta = useCallback(async () => {
    const { data, error } = await supabase.rpc('fn_bom_meta', { p_tenant: tenant })
    if (error) {
      flashRef.current(errMsg(error), false)
      return
    }
    setMeta(data as Meta)
  }, [supabase, tenant])
  useEffect(() => {
    loadMeta()
  }, [loadMeta])
  useEffect(() => {
    const t = setTimeout(() => setQx(q), 300)
    return () => clearTimeout(t)
  }, [q])

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase.rpc('fn_recipe_list', { p_tenant: tenant, p_q: qx || null })
    setLoading(false)
    if (error) {
      flashRef.current(errMsg(error), false)
      return
    }
    setList((data || { recipes: [], missing: [] }) as Any)
  }, [supabase, tenant, qx])
  useEffect(() => {
    load()
  }, [load])

  const noCompany = !meta?.company_uid
  const w = !!meta?.can_write
  const tabBtn = (k: 'recipes' | 'types', label: string) => (
    <button
      key={k}
      onClick={() => setTab(k)}
      style={{
        fontFamily: mono,
        fontSize: 12,
        letterSpacing: '0.04em',
        padding: '8px 14px',
        cursor: 'pointer',
        background: 'transparent',
        border: 'none',
        borderBottom: `2px solid ${tab === k ? '#38BDF8' : 'transparent'}`,
        color: tab === k ? C.text : C.faint,
      }}
    >
      {label}
    </button>
  )

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {toast}
      <PageHeader
        kicker={(meta?.company_name || '').toUpperCase()}
        title="BILL OF MATERIAL"
        sub="WHAT EACH MADE ITEM IS BUILT FROM · ANY NUMBER OF LEVELS · QUANTITIES AND LOSSES"
        right={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {isPlatformAdmin && (
              <Select
                value={company}
                onChange={(v: string) => setCompany(v)}
                style={{ width: 240 }}
                placeholder="Pick a company"
                options={(meta?.companies || []).map(c => ({ value: c.tenant_id, label: `${c.name} (${c.items})` }))}
              />
            )}
            <Link
              href="/admin/items"
              style={{ fontFamily: mono, fontSize: 12, color: C.sec, textDecoration: 'none', letterSpacing: '0.03em' }}
            >
              ← ITEMS
            </Link>
            {w && tab === 'recipes' && <Btn onClick={() => setOpen({ id: null })}>+ NEW BILL OF MATERIAL</Btn>}
            {w && tab === 'types' && <Btn onClick={() => setTypeEdit({})}>+ NEW TYPE</Btn>}
          </div>
        }
      />

      <div style={{ display: 'flex', gap: 4, borderBottom: `1px solid ${C.border}`, marginBottom: 14 }}>
        {tabBtn('recipes', 'BILLS OF MATERIAL')}
        {tabBtn('types', 'ITEM TYPES')}
      </div>

      {noCompany ? (
        <Panel>
          <Empty>PICK A COMPANY</Empty>
        </Panel>
      ) : tab === 'types' ? (
        <TypesTable meta={meta!} onOpen={t => setTypeEdit(t)} />
      ) : (
        <>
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
                onChange={(e: any) => setQ(e.target.value)}
                placeholder="Search made item or component…"
                style={{ width: 320 }}
              />
              <span style={{ ...lab, marginLeft: 'auto' }}>
                {loading ? 'LOADING…' : `${(list.recipes || []).length}`} <span>BILLS OF MATERIAL</span>
              </span>
            </div>
            <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 360px)' }}>
              {(list.recipes || []).length === 0 ? (
                <Empty>{loading ? 'LOADING…' : 'NO BILLS OF MATERIAL YET'}</Empty>
              ) : (
                <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
                  <thead style={{ position: 'sticky', top: 0, background: C.surface, zIndex: 1 }}>
                    <tr>
                      <Th>MADE ITEM</Th>
                      <Th>DESCRIPTION</Th>
                      <Th>TYPE</Th>
                      <Th>MAKES</Th>
                      <Th>ALT.</Th>
                      <Th>VERSION</Th>
                      <Th>LINES</Th>
                      <Th>FROM</Th>
                      <Th>TO</Th>
                      <Th>STATUS</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {(list.recipes as Any[]).map(r => (
                      <tr
                        key={r.recipe_id}
                        onClick={() => setOpen({ id: r.recipe_id })}
                        style={{ cursor: 'pointer' }}
                        onMouseEnter={e => (e.currentTarget.style.background = 'rgba(56,189,248,0.05)')}
                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                      >
                        <Td style={{ fontFamily: mono, color: C.text, whiteSpace: 'nowrap' }}>{r.item_code}</Td>
                        <Td
                          style={{
                            fontFamily: exo,
                            color: C.sec,
                            maxWidth: 360,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {itemDisplayName(r)}
                        </Td>
                        <Td>
                          <Badge color={KIND_COLOR[r.kind] || C.muted}>{r.type_code}</Badge>
                        </Td>
                        <Td style={{ fontFamily: mono, whiteSpace: 'nowrap' }}>
                          {fmt(r.base_qty)} {r.uom}
                        </Td>
                        <Td style={{ fontFamily: mono }}>{r.alternative}</Td>
                        <Td style={{ fontFamily: mono }}>{r.version}</Td>
                        <Td style={{ fontFamily: mono }}>{r.lines}</Td>
                        <Td style={{ fontFamily: mono, whiteSpace: 'nowrap' }}>{s(r.effective_from)}</Td>
                        <Td style={{ fontFamily: mono, whiteSpace: 'nowrap' }}>{s(r.effective_to)}</Td>
                        <Td>
                          <Badge color={STATUS_COLOR[r.status] || C.muted}>{r.status}</Badge>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Panel>
          {num(list.missing_total) > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ ...lab, marginBottom: 6 }}>
                MADE IN-HOUSE ITEMS WITHOUT A BILL OF MATERIAL ·{' '}
                <span style={{ color: C.text }}>{fmt(list.missing_total)}</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {(list.missing as Any[]).map(m => (
                  <button
                    key={m.item_code}
                    disabled={!w}
                    onClick={() => setOpen({ id: null, item: m })}
                    title={s(m.description)}
                    style={{
                      fontFamily: mono,
                      fontSize: 11,
                      padding: '4px 8px',
                      borderRadius: 4,
                      border: `1px solid ${C.border}`,
                      background: 'transparent',
                      color: C.sec,
                      cursor: w ? 'pointer' : 'default',
                    }}
                  >
                    + {m.item_code}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {open && meta && (
        <RecipeDrawer
          id={open.id}
          startItem={open.item}
          meta={meta}
          supabase={supabase}
          flash={flash}
          tenant={tenant}
          onClose={() => setOpen(null)}
          onChanged={(id?: number | null) => {
            load()
            if (id !== undefined) setOpen(id === null ? null : { id })
          }}
        />
      )}
      {typeEdit && meta && (
        <TypeDrawer
          row={typeEdit}
          meta={meta}
          supabase={supabase}
          flash={flash}
          tenant={tenant}
          onClose={() => setTypeEdit(null)}
          onSaved={() => {
            setTypeEdit(null)
            loadMeta()
          }}
        />
      )}
    </div>
  )
}

function TypesTable({ meta, onOpen }: { meta: Meta; onOpen: (t: Any) => void }) {
  return (
    <Panel>
      <div style={{ overflow: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
          <thead style={{ background: C.surface }}>
            <tr>
              <Th>CODE</Th>
              <Th>NAME</Th>
              <Th>NAME (ARABIC)</Th>
              <Th>KIND</Th>
              <Th>ITEMS</Th>
              <Th>STOCKED</Th>
            </tr>
          </thead>
          <tbody>
            {meta.types.map(t => (
              <tr
                key={t.code}
                onClick={() => onOpen(t)}
                style={{ cursor: 'pointer' }}
                onMouseEnter={e => (e.currentTarget.style.background = 'rgba(56,189,248,0.05)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <Td style={{ fontFamily: mono, color: C.text }}>{t.code}</Td>
                <Td style={{ fontFamily: exo }}>{t.name}</Td>
                <Td style={{ fontFamily: exo }}>
                  <span dir="rtl">{t.name_ar}</span>
                </Td>
                <Td>
                  <Badge color={KIND_COLOR[t.kind] || C.muted}>{t.kind}</Badge>
                </Td>
                <Td style={{ fontFamily: mono, textAlign: 'right' }}>{fmt(t.items)}</Td>
                <Td style={{ fontFamily: mono }}>{t.is_stocked ? 'Yes' : 'No'}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ ...lab, padding: '10px 16px', borderTop: `1px solid ${C.border}` }}>
        KIND DECIDES HOW AN ITEM IS TREATED · ASSEMBLY AND SUB-ASSEMBLY ARE KIND SEMI
      </div>
    </Panel>
  )
}

function TypeDrawer({
  row,
  meta,
  supabase,
  flash,
  tenant,
  onClose,
  onSaved,
}: {
  row: Any
  meta: Meta
  supabase: any
  flash: (m: string, ok?: boolean) => void
  tenant: string | null
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row.code
  const [f, setF] = useState<Any>(() => ({
    code: s(row.code),
    name: s(row.name),
    name_ar: s(row.name_ar),
    kind: row.kind || 'SEMI',
    prefix: s(row.prefix),
    is_stocked: row.is_stocked !== false,
  }))
  const [busy, setBusy] = useState(false)
  const w = meta.can_write
  const up = (p: Any) => setF((x: Any) => ({ ...x, ...p }))
  async function save() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_item_type_save', { p_tenant: tenant, p_type: f, p_is_new: isNew })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(isNew ? 'Item type added' : 'Item type saved')
    onSaved()
  }
  async function remove() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_item_type_remove', { p_tenant: tenant, p_code: row.code })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Item type removed')
    onSaved()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width={520}
      kicker="ITEM TYPES"
      title={isNew ? 'New item type' : row.code}
      footer={
        <>
          {!isNew && w && num(row.items) === 0 && (
            <Btn variant="ghost" color="#FB7185" onClick={remove} disabled={busy}>
              REMOVE
            </Btn>
          )}
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            {w ? 'CANCEL' : 'CLOSE'}
          </Btn>
          {w && (
            <Btn disabled={busy || !f.name.trim() || !f.code.trim()} onClick={save}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          )}
        </>
      }
    >
      {isNew && (
        <Field label="TYPE CODE" required>
          <Input
            value={f.code}
            onChange={(e: any) => up({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') })}
            placeholder="e.g. ASSEMBLY"
          />
        </Field>
      )}
      <Field label="NAME" required>
        <Input value={f.name} disabled={!w} onChange={(e: any) => up({ name: e.target.value })} />
      </Field>
      <Field label="NAME (ARABIC)">
        <Input value={f.name_ar} disabled={!w} dir="rtl" onChange={(e: any) => up({ name_ar: e.target.value })} />
      </Field>
      <Field label="KIND" required>
        {w ? (
          <Select
            value={f.kind}
            onChange={(v: string) => up({ kind: v })}
            options={meta.kinds.map(k => ({ value: k, label: k }))}
          />
        ) : (
          <Input value={f.kind} disabled />
        )}
      </Field>
      <Field label="CODE PREFIX">
        <Input
          value={f.prefix}
          disabled={!w}
          onChange={(e: any) => up({ prefix: e.target.value.toUpperCase() })}
          placeholder="e.g. ASM-"
        />
      </Field>
      <label style={{ ...lab, display: 'flex', gap: 6, alignItems: 'center' }}>
        <input
          type="checkbox"
          checked={!!f.is_stocked}
          disabled={!w}
          onChange={e => up({ is_stocked: e.target.checked })}
        />
        KEPT IN STOCK
      </label>
      {!isNew && (
        <div style={{ ...lab, marginTop: 12 }}>
          ITEMS OF THIS TYPE · <span style={{ color: C.text }}>{fmt(row.items)}</span>
        </div>
      )}
    </Drawer>
  )
}

function ItemPick({
  supabase,
  tenant,
  value,
  onPick,
  disabled,
  madeOnly,
}: {
  supabase: any
  tenant: string | null
  value: string
  onPick: (it: Any) => void
  disabled?: boolean
  madeOnly?: boolean
}) {
  const [q, setQ] = useState(value)
  const [hits, setHits] = useState<Any[]>([])
  const [show, setShow] = useState(false)
  useEffect(() => {
    setQ(value)
  }, [value])
  useEffect(() => {
    if (!show || q.trim().length < 2) {
      setHits([])
      return
    }
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc('fn_bom_item_search', { p_tenant: tenant, p_q: q.trim(), p_limit: 12 })
      setHits(((data || []) as Any[]).filter(h => !madeOnly || h.is_manufacturable))
    }, 250)
    return () => clearTimeout(t)
  }, [q, show, supabase, tenant, madeOnly])
  return (
    <div style={{ position: 'relative' }}>
      <input
        value={q}
        disabled={disabled}
        onChange={e => {
          setQ(e.target.value)
          setShow(true)
        }}
        onFocus={() => setShow(true)}
        onBlur={() => setTimeout(() => setShow(false), 200)}
        placeholder="Code or words…"
        style={{
          fontFamily: mono,
          fontSize: 13,
          minWidth: 150,
          width: '100%',
          padding: '7px 9px',
          borderRadius: 6,
          border: `1px solid ${C.border}`,
          background: 'transparent',
          color: C.text,
          outline: 'none',
        }}
      />
      {show && hits.length > 0 && (
        <div
          style={{
            position: 'absolute',
            zIndex: 30,
            top: '100%',
            left: 0,
            minWidth: 380,
            maxHeight: 260,
            overflow: 'auto',
            background: C.surface,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
          }}
        >
          {hits.map(h => (
            <div
              key={h.item_code}
              onMouseDown={() => {
                onPick(h)
                setQ(h.item_code)
                setShow(false)
              }}
              style={{
                padding: '6px 10px',
                cursor: 'pointer',
                borderBottom: `1px solid ${C.border}`,
                display: 'flex',
                gap: 8,
                alignItems: 'center',
              }}
            >
              <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.item_code}</span>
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
                {itemDisplayName(h)}
              </span>
              <Badge color={KIND_COLOR[h.kind] || C.muted}>{h.type_code}</Badge>
              {h.has_recipe && <span style={{ ...lab, color: '#22C55E' }}>HAS BILL OF MATERIAL</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

type Line = {
  component_code: string
  description: string
  type_code: string
  kind: string
  uom: string
  qty: string
  qty_basis: string
  losses: { loss_class: string; loss_pct: string }[]
  alt_group: string
  alt_priority: string
  has_recipe?: boolean
}
const blankLine = (): Line => ({
  component_code: '',
  description: '',
  type_code: '',
  kind: '',
  uom: '',
  qty: '',
  qty_basis: 'VARIABLE',
  losses: [],
  alt_group: '',
  alt_priority: '',
})

function RecipeDrawer({
  id,
  startItem,
  meta,
  supabase,
  flash,
  tenant,
  onClose,
  onChanged,
}: {
  id: number | null
  startItem?: Any
  meta: Meta
  supabase: any
  flash: (m: string, ok?: boolean) => void
  tenant: string | null
  onClose: () => void
  onChanged: (id?: number | null) => void
}) {
  const [h, setH] = useState<Any>(() => ({
    item_code: s(startItem?.item_code),
    description: s(startItem?.description),
    uom: '',
    base_qty: '1',
    alternative: '1',
    effective_from: todayIso(),
    effective_to: '',
    note: '',
    status: 'DRAFT',
    version: '',
  }))
  const [lines, setLines] = useState<Line[]>(() => [blankLine()])
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(id === null)
  const [ex, setEx] = useState<Any | null>(null)
  const [exQty, setExQty] = useState('1')
  const [exDate, setExDate] = useState(todayIso())
  const flashRef = useRef(flash)
  flashRef.current = flash

  useEffect(() => {
    if (id === null) return
    let on = true
    supabase.rpc('fn_recipe_get', { p_tenant: tenant, p_recipe_id: id }).then(({ data, error }: any) => {
      if (!on) return
      if (error) {
        flashRef.current(errMsg(error), false)
        return
      }
      const r = data as Any
      setH({
        item_code: r.item_code,
        description: r.description,
        uom: r.uom,
        base_qty: s(r.base_qty),
        alternative: s(r.alternative),
        effective_from: s(r.effective_from),
        effective_to: s(r.effective_to),
        note: s(r.note),
        status: r.status,
        version: s(r.version),
        approved_by: s(r.approved_by),
        approved_at: s(r.approved_at),
      })
      setLines(
        (r.lines as Any[]).map(l => ({
          component_code: l.component_code,
          description: s(l.description),
          type_code: s(l.type_code),
          kind: s(l.kind),
          uom: s(l.uom),
          qty: s(l.qty),
          qty_basis: l.qty_basis,
          losses: ((l.losses || []) as Any[]).map(x => ({ loss_class: x.loss_class, loss_pct: s(x.loss_pct) })),
          alt_group: s(l.alt_group),
          alt_priority: s(l.alt_priority),
          has_recipe: !!l.has_recipe,
        })),
      )
      setLoaded(true)
    })
    return () => {
      on = false
    }
  }, [id, supabase, tenant])

  const edit = meta.can_write && h.status === 'DRAFT'
  const up = (p: Any) => setH((x: Any) => ({ ...x, ...p }))
  const setLine = (i: number, p: Partial<Line>) => setLines(ls => ls.map((l, k) => (k === i ? { ...l, ...p } : l)))
  const total = (l: Line) => l.losses.reduce((a, x) => a + num(x.loss_pct), 0)

  function payload() {
    return {
      recipe_id: id,
      item_code: h.item_code,
      base_qty: h.base_qty,
      alternative: h.alternative,
      effective_from: h.effective_from,
      effective_to: h.effective_to || null,
      note: h.note,
      lines: lines
        .filter(l => l.component_code.trim())
        .map(l => ({
          component_code: l.component_code,
          qty: l.qty,
          qty_basis: l.qty_basis,
          losses: l.losses
            .filter(x => num(x.loss_pct) !== 0)
            .map(x => ({ loss_class: x.loss_class, loss_pct: x.loss_pct })),
          alt_group: l.alt_group,
          alt_priority: l.alt_priority,
        })),
    }
  }
  function check(): string | null {
    if (!h.item_code.trim()) return 'Pick the item this bill of material makes'
    const ls = lines.filter(l => l.component_code.trim())
    if (!ls.length) return 'Add at least one line'
    for (const l of ls) {
      if (num(l.qty) <= 0) return `${l.component_code}: qty must be above 0`
      if (total(l) >= 100) return `${l.component_code}: the losses must add up to less than 100 %`
      if (l.losses.some(x => num(x.loss_pct) !== 0 && !x.loss_class))
        return `${l.component_code}: every loss needs a class`
      if (new Set(l.losses.map(x => x.loss_class)).size < l.losses.length)
        return `${l.component_code}: each loss class only once per line`
    }
    return null
  }
  async function save(then?: 'APPROVE') {
    const bad = check()
    if (bad) return flash(bad, false)
    setBusy(true)
    const { data, error } = await supabase.rpc('fn_recipe_save', { p_tenant: tenant, p_recipe: payload() })
    if (error) {
      setBusy(false)
      return flash(errMsg(error), false)
    }
    const rid = Number((data as Any)?.recipe_id)
    if (then === 'APPROVE') {
      const r2 = await supabase.rpc('fn_recipe_status', { p_tenant: tenant, p_recipe_id: rid, p_action: 'APPROVE' })
      setBusy(false)
      if (r2.error) {
        flash(errMsg(r2.error), false)
        onChanged(rid)
        return
      }
      flash('Bill of material approved')
    } else {
      setBusy(false)
      flash('Bill of material saved as draft')
    }
    onChanged(rid)
  }
  async function act(action: 'RETIRE' | 'DELETE') {
    setBusy(true)
    const { error } = await supabase.rpc('fn_recipe_status', { p_tenant: tenant, p_recipe_id: id, p_action: action })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(action === 'DELETE' ? 'Draft deleted' : 'Bill of material retired')
    onChanged(action === 'DELETE' ? null : id)
  }
  async function newVersion() {
    setBusy(true)
    const { data, error } = await supabase.rpc('fn_recipe_new_version', { p_tenant: tenant, p_recipe_id: id })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('New draft version made')
    onChanged(Number((data as Any)?.recipe_id))
  }
  async function explode() {
    const { data, error } = await supabase.rpc('fn_bom_explode', {
      p_tenant: tenant,
      p_item: h.item_code,
      p_qty: num(exQty) || 1,
      p_as_of: exDate || null,
      p_drafts: true,
    })
    if (error) return flash(errMsg(error), false)
    setEx(data as Any)
  }

  const cell = { padding: '4px 6px', borderBottom: `1px solid ${C.border}`, verticalAlign: 'top' } as const
  return (
    <Drawer
      open
      onClose={onClose}
      width={1100}
      kicker={`BILL OF MATERIAL · ${(meta.company_name || '').toUpperCase()}`}
      title={id === null ? 'New bill of material' : `${h.item_code} · v${h.version}`}
      footer={
        <>
          {meta.can_write && id !== null && h.status === 'DRAFT' && (
            <Btn variant="ghost" color="#FB7185" disabled={busy} onClick={() => act('DELETE')}>
              DELETE DRAFT
            </Btn>
          )}
          {meta.can_write && h.status === 'APPROVED' && (
            <Btn variant="ghost" color="#FB7185" disabled={busy} onClick={() => act('RETIRE')}>
              RETIRE
            </Btn>
          )}
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            CLOSE
          </Btn>
          {meta.can_write && id !== null && h.status !== 'DRAFT' && (
            <Btn disabled={busy} onClick={newVersion}>
              NEW VERSION
            </Btn>
          )}
          {edit && (
            <Btn variant="ghost" disabled={busy || !loaded} onClick={() => save()}>
              {busy ? 'SAVING…' : 'SAVE DRAFT'}
            </Btn>
          )}
          {edit && (
            <Btn disabled={busy || !loaded} onClick={() => save('APPROVE')}>
              APPROVE
            </Btn>
          )}
        </>
      }
    >
      {!meta.can_write && <div style={{ ...lab, marginBottom: 10 }}>READ ONLY</div>}
      {meta.can_write && h.status !== 'DRAFT' && (
        <div style={{ ...lab, marginBottom: 10 }}>AN APPROVED BILL OF MATERIAL IS NEVER CHANGED · USE NEW VERSION</div>
      )}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
        <Badge color={STATUS_COLOR[h.status] || C.muted}>{h.status}</Badge>
        {h.approved_by && (
          <span style={lab}>
            {h.approved_by} · {s(h.approved_at).slice(0, 10)}
          </span>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr', gap: 12 }}>
        <Field label="ITEM MADE" required>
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
              onChange={(e: any) => up({ base_qty: e.target.value })}
            />
            <span style={lab}>{h.uom}</span>
          </div>
        </Field>
        <Field label="ALTERNATIVE">
          <Input
            value={h.alternative}
            disabled={!edit || id !== null}
            inputMode="numeric"
            onChange={(e: any) => up({ alternative: e.target.value })}
          />
        </Field>
        <Field label="EFFECTIVE FROM" required>
          <Input
            type="date"
            value={h.effective_from}
            disabled={!edit}
            onChange={(e: any) => up({ effective_from: e.target.value })}
          />
        </Field>
        <Field label="EFFECTIVE TO">
          <Input
            type="date"
            value={h.effective_to}
            disabled={!edit}
            onChange={(e: any) => up({ effective_to: e.target.value })}
          />
        </Field>
      </div>
      <Field label="NOTE">
        <Input value={h.note} disabled={!edit} onChange={(e: any) => up({ note: e.target.value })} />
      </Field>

      <div style={{ ...lab, margin: '10px 0 6px' }}>LINES · WHAT GOES INTO THE BASE QTY</div>
      <div style={{ overflow: 'auto', border: `1px solid ${C.border}`, borderRadius: 6 }}>
        <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
          <thead style={{ background: C.surface }}>
            <tr>
              <Th>#</Th>
              <Th>COMPONENT</Th>
              <Th>TYPE</Th>
              <Th>QTY</Th>
              <Th>UNIT</Th>
              <Th>PER</Th>
              <Th>LOSSES (ADD UP)</Th>
              <Th>TOTAL LOSS</Th>
              <Th>SUBSTITUTE GROUP</Th>
              <Th>PRIORITY</Th>
              <Th> </Th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td style={{ ...cell, fontFamily: mono, color: C.faint }}>{(i + 1) * 10}</td>
                <td style={{ ...cell, minWidth: 220 }}>
                  {edit ? (
                    <ItemPick
                      supabase={supabase}
                      tenant={tenant}
                      value={l.component_code}
                      onPick={it =>
                        setLine(i, {
                          component_code: it.item_code,
                          description: s(it.description),
                          type_code: s(it.type_code),
                          kind: s(it.kind),
                          uom: s(it.base_uom),
                          has_recipe: !!it.has_recipe,
                        })
                      }
                    />
                  ) : (
                    <span style={{ fontFamily: mono, color: C.text }}>{l.component_code}</span>
                  )}
                  <div
                    style={{
                      fontFamily: exo,
                      fontSize: 11,
                      color: C.faint,
                      maxWidth: 260,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {itemDisplayName(l)}
                  </div>
                  {l.has_recipe && <div style={{ ...lab, color: '#22C55E' }}>HAS BILL OF MATERIAL · NEXT LEVEL</div>}
                </td>
                <td style={cell}>
                  {l.type_code && <Badge color={KIND_COLOR[l.kind] || C.muted}>{l.type_code}</Badge>}
                </td>
                <td style={{ ...cell, width: 100 }}>
                  <Input
                    value={l.qty}
                    disabled={!edit}
                    inputMode="decimal"
                    onChange={(e: any) => setLine(i, { qty: e.target.value })}
                    style={{ width: 90 }}
                  />
                </td>
                <td style={{ ...cell, fontFamily: mono }}>{l.uom}</td>
                <td style={{ ...cell, width: 130 }}>
                  {edit ? (
                    <Select
                      value={l.qty_basis}
                      onChange={(v: string) => setLine(i, { qty_basis: v })}
                      options={[
                        { value: 'VARIABLE', label: 'Base qty' },
                        { value: 'FIXED', label: 'Batch (fixed)' },
                      ]}
                    />
                  ) : (
                    <span style={lab}>{l.qty_basis === 'FIXED' ? 'Batch (fixed)' : 'Base qty'}</span>
                  )}
                </td>
                <td style={{ ...cell, minWidth: 250 }}>
                  {l.losses.map((x, k) => (
                    <div key={k} style={{ display: 'flex', gap: 4, alignItems: 'center', marginBottom: 4 }}>
                      {edit ? (
                        <Select
                          value={x.loss_class}
                          placeholder="Class"
                          style={{ width: 150 }}
                          onChange={(v: string) =>
                            setLine(i, { losses: l.losses.map((y, j) => (j === k ? { ...y, loss_class: v } : y)) })
                          }
                          options={meta.loss_classes.map(c => ({ value: c, label: LOSS_LABEL[c] || c }))}
                        />
                      ) : (
                        <span style={{ fontFamily: exo, fontSize: 12, width: 110 }}>
                          {LOSS_LABEL[x.loss_class] || x.loss_class}
                        </span>
                      )}
                      <Input
                        value={x.loss_pct}
                        disabled={!edit}
                        inputMode="decimal"
                        style={{ width: 64 }}
                        onChange={(e: any) =>
                          setLine(i, {
                            losses: l.losses.map((y, j) => (j === k ? { ...y, loss_pct: e.target.value } : y)),
                          })
                        }
                      />
                      <span style={lab}>%</span>
                      {edit && (
                        <button
                          onClick={() => setLine(i, { losses: l.losses.filter((_, j) => j !== k) })}
                          title="Remove"
                          style={{ background: 'transparent', border: 'none', color: C.faint, cursor: 'pointer' }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                  {edit && l.losses.length < meta.loss_classes.length && (
                    <button
                      onClick={() =>
                        setLine(i, {
                          losses: [
                            ...l.losses,
                            {
                              loss_class: meta.loss_classes.find(c => !l.losses.some(y => y.loss_class === c)) || '',
                              loss_pct: '',
                            },
                          ],
                        })
                      }
                      style={{
                        ...lab,
                        background: 'transparent',
                        border: `1px dashed ${C.border}`,
                        borderRadius: 4,
                        padding: '3px 8px',
                        cursor: 'pointer',
                        color: C.sec,
                      }}
                    >
                      + LOSS
                    </button>
                  )}
                  {!edit && l.losses.length === 0 && <span style={lab}>—</span>}
                </td>
                <td
                  style={{
                    ...cell,
                    fontFamily: mono,
                    color: total(l) >= 100 ? '#FB7185' : C.text,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {fmt(total(l))} %
                </td>
                <td style={{ ...cell, width: 110 }}>
                  <Input
                    value={l.alt_group}
                    disabled={!edit}
                    onChange={(e: any) => setLine(i, { alt_group: e.target.value.toUpperCase() })}
                    style={{ width: 100 }}
                  />
                </td>
                <td style={{ ...cell, width: 70 }}>
                  <Input
                    value={l.alt_priority}
                    disabled={!edit || !l.alt_group}
                    inputMode="numeric"
                    onChange={(e: any) => setLine(i, { alt_priority: e.target.value })}
                    style={{ width: 60 }}
                  />
                </td>
                <td style={cell}>
                  {edit && (
                    <button
                      onClick={() => setLines(ls => (ls.length > 1 ? ls.filter((_, k) => k !== i) : [blankLine()]))}
                      title="Remove line"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: C.faint,
                        cursor: 'pointer',
                        fontSize: 16,
                      }}
                    >
                      ×
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && (
        <div style={{ marginTop: 8 }}>
          <Btn small variant="ghost" onClick={() => setLines(ls => [...ls, blankLine()])}>
            + ADD LINE
          </Btn>
        </div>
      )}
      <div style={{ ...lab, marginTop: 8 }}>
        NEEDED = QTY ÷ (1 − TOTAL LOSS %) · A SUBSTITUTE GROUP USES ONLY ONE OF ITS ITEMS, THE LOWEST PRIORITY FIRST
      </div>

      {id !== null && h.item_code && (
        <div style={{ marginTop: 16, borderTop: `1px solid ${C.border}`, paddingTop: 12 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ ...lab, alignSelf: 'center' }}>ALL LEVELS</div>
            <Field label="QTY TO MAKE">
              <Input
                value={exQty}
                inputMode="decimal"
                onChange={(e: any) => setExQty(e.target.value)}
                style={{ width: 110 }}
              />
            </Field>
            <Field label="ON DATE">
              <Input type="date" value={exDate} onChange={(e: any) => setExDate(e.target.value)} />
            </Field>
            <div style={{ marginBottom: 12 }}>
              <Btn small onClick={explode}>
                SHOW ALL LEVELS
              </Btn>
            </div>
          </div>
          {ex && (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,1fr)', gap: 16 }}>
              <div style={{ overflow: 'auto', border: `1px solid ${C.border}`, borderRadius: 6 }}>
                <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
                  <thead style={{ background: C.surface }}>
                    <tr>
                      <Th>ITEM</Th>
                      <Th>TYPE</Th>
                      <Th>NEEDED</Th>
                      <Th>LOSS</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {(ex.rows as Any[]).map((r, i) => (
                      <tr key={i}>
                        <Td style={{ whiteSpace: 'nowrap' }}>
                          <span style={{ paddingLeft: r.depth * 18, fontFamily: mono, color: C.text }}>
                            {r.depth ? '└ ' : ''}
                            {r.item_code}
                          </span>
                          <span style={{ fontFamily: exo, fontSize: 11, color: C.faint, marginLeft: 8 }}>
                            {itemDisplayName(r)}
                          </span>
                        </Td>
                        <Td>
                          <Badge color={KIND_COLOR[r.kind] || C.muted}>{r.type_code}</Badge>
                        </Td>
                        <Td style={{ fontFamily: mono, textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {fmt(r.qty)} {r.uom}
                        </Td>
                        <Td style={{ fontFamily: mono, fontSize: 11, whiteSpace: 'nowrap' }}>
                          {((r.losses || []) as Any[])
                            .map(x => `${LOSS_LABEL[x.loss_class] || x.loss_class} ${fmt(x.loss_pct)}%`)
                            .join(' + ')}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ overflow: 'auto', border: `1px solid ${C.border}`, borderRadius: 6 }}>
                <div style={{ ...lab, padding: '8px 10px' }}>TO BUY OR TAKE FROM STOCK</div>
                <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
                  <thead style={{ background: C.surface }}>
                    <tr>
                      <Th>ITEM</Th>
                      <Th>TYPE</Th>
                      <Th>TOTAL</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {(ex.buy as Any[]).map(b => (
                      <tr key={b.item_code}>
                        <Td style={{ fontFamily: mono, color: C.text }}>
                          {b.item_code}
                          <div style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>{itemDisplayName(b)}</div>
                        </Td>
                        <Td>
                          <Badge color={KIND_COLOR[b.kind] || C.muted}>{b.type_code}</Badge>
                        </Td>
                        <Td style={{ fontFamily: mono, textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {fmt(b.qty)} {b.uom}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </Drawer>
  )
}
