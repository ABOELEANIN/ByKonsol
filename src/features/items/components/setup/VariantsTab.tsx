// Item setup: VARIANTS tab (item.variant_scale, item.variant_axis, item.size_pack, size quantities).
import type { Db } from '@/infra/supabase/types'
import { changeVariants } from '../../data/items'
import {
  itemxGet,
  itemxPackRemove,
  itemxPackSave,
  itemxPacks,
  itemxScaleRemove,
  itemxScaleSave,
  itemxSizeQtyGet,
  itemxSizeQtySave,
  recipeList,
} from '../../data/items'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Badge, Btn, C, Drawer, Empty, Field, Input, Panel, Select, Td, Th, errMsg, exo, mono } from '@/shared/ui/kit'
import {
  type Any,
  asRow,
  s,
  lab,
  fmt,
  codeOf,
  AXIS_KINDS,
  opt,
  inp,
  grid,
  Section,
  Check,
  Search,
  type P,
} from './shared'

// ================================================================ SIZES & COLOURS (garment variants)
/** One variant axis of a style item: which list it draws from and the values picked. */
type Axis = { axis: string; scale: string; label: string; values: string[] }

export function VariantsTab({ meta, supabase, tenant, flash, reloadMeta }: P) {
  const [scaleEdit, setScaleEdit] = useState<Any | null>(null)
  const [style, setStyle] = useState('')
  const [d, setD] = useState<Any | null>(null)
  const [axes, setAxes] = useState<Axis[]>([])
  const [packs, setPacks] = useState<Any>(asRow({ variants: [], packs: [] }))
  const [packEdit, setPackEdit] = useState<Any | null>(null)
  const [recipeId, setRecipeId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const w = !!meta.can_write
  const scales = (meta.scales || []) as Any[]
  const flashRef = useRef(flash)
  flashRef.current = flash

  const load = useCallback(
    async (c: string) => {
      if (!c) {
        setD(null)
        return
      }
      const [g, pk, rl] = await Promise.all([
        itemxGet(supabase, { p_tenant: tenant, p_item: c }),
        itemxPacks(supabase, { p_tenant: tenant, p_parent: c }),
        recipeList(supabase, { p_tenant: tenant, p_q: c }),
      ])
      if (g.error) {
        flashRef.current(errMsg(g.error), false)
        return
      }
      setD(g.data as Any)
      setAxes(
        ((g.data as Any).axes || []).map((a): Axis => ({
          axis: s(a.axis),
          scale: s(a.scale),
          label: s(a.label),
          values: (a.values || []).map(v => s(v)),
        })),
      )
      setPacks((pk.data || { variants: [], packs: [] }) as Any)
      const r =
        (((rl.data as Any)?.recipes || []) as Any[]).find(x => x.item_code === c && x.status === 'DRAFT') ||
        (((rl.data as Any)?.recipes || []) as Any[]).find(x => x.item_code === c)
      setRecipeId(r ? Number(r.recipe_id) : null)
    },
    [supabase, tenant],
  )
  useEffect(() => {
    load(style)
  }, [style, load])

  async function call(fn: string, args: Record<string, unknown>, ok: string) {
    setBusy(true)
    const { data, error } = await changeVariants(supabase, fn, tenant, args)
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return null
    }
    flash(ok)
    return data
  }
  const i = d?.item || ({} as Any)
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Section
        title="SIZE RUNS & COLOUR LISTS"
        sub="GOODS_SERVICES.VARIANT_SCALE · DEFINE ONCE, USE ON EVERY STYLE"
        right={w && <Btn onClick={() => setScaleEdit(asRow({ kind: 'SIZE', values: [] }))}>+ NEW LIST</Btn>}
      >
        {scales.length === 0 ? (
          <Empty>NO LISTS YET · E.G. SIZES XS–XXL, COLOURS</Empty>
        ) : (
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <Th>CODE</Th>
                <Th>KIND</Th>
                <Th>NAME</Th>
                <Th>VALUES</Th>
              </tr>
            </thead>
            <tbody>
              {scales.map(x => (
                <tr key={x.code} onClick={() => setScaleEdit(x)} style={{ cursor: 'pointer' }}>
                  <Td style={{ fontFamily: mono, color: C.text }}>{x.code}</Td>
                  <Td>
                    <Badge color={x.kind === 'COLOUR' ? '#F472B6' : '#38BDF8'}>{x.kind}</Badge>
                  </Td>
                  <Td style={{ fontFamily: exo }}>{x.name}</Td>
                  <Td>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {((x.values || []) as Any[])
                        .filter(v => v.active)
                        .map(v => (
                          <span
                            key={v.value_code}
                            style={{
                              fontFamily: mono,
                              fontSize: 11,
                              padding: '2px 6px',
                              borderRadius: 4,
                              border: `1px solid ${C.border}`,
                              display: 'inline-flex',
                              gap: 4,
                              alignItems: 'center',
                            }}
                          >
                            {v.color_hex && (
                              <span
                                style={{
                                  width: 10,
                                  height: 10,
                                  borderRadius: 2,
                                  background: v.color_hex,
                                  display: 'inline-block',
                                }}
                              />
                            )}
                            {v.value_code}
                          </span>
                        ))}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Panel>
        <div style={{ padding: '12px 16px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={lab}>STYLE</span>
          <div style={{ width: 420 }}>
            <Search
              rpc="fn_itemx_item_search"
              supabase={supabase}
              tenant={tenant}
              value={style}
              onPick={h => setStyle(h.code)}
              placeholder="Search the style (parent goods)…"
              keyOf={h => h.code}
              render={h => (
                <>
                  <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.code}</span>
                  <span style={{ fontFamily: exo, color: C.sec, fontSize: 12, flex: 1 }}>{h.name}</span>
                  {h.is_template && <Badge color="#FB923C">STYLE</Badge>}
                  {h.parent && <span style={lab}>VARIANT</span>}
                </>
              )}
            />
          </div>
          {d && (
            <>
              <span style={{ fontFamily: exo, color: C.text }}>{i.description}</span>
              <Badge color={i.status === 'DRAFT' ? '#94A3B8' : '#22C55E'}>{i.status}</Badge>
              {i.is_template ? <Badge color="#FB923C">STYLE</Badge> : <span style={lab}>NOT A STYLE YET</span>}
              <span style={lab}>
                VARIANTS <span style={{ color: C.text }}>{fmt(d.variants)}</span>
              </span>
            </>
          )}
        </div>
      </Panel>

      {d && !i.is_template && (
        <Section title="MAKE THIS A STYLE">
          {i.parent_code ? (
            <div style={lab}>THIS IS A VARIANT OF {i.parent_code}</div>
          ) : i.status !== 'DRAFT' ? (
            <div style={lab}>ONLY A DRAFT CAN BECOME A STYLE · CREATE A NEW DRAFT FOR THE STYLE</div>
          ) : (
            w && (
              <Btn
                disabled={busy}
                onClick={async () => {
                  const r = await call('fn_itemx_template_set', { p_item: style, p_on: true }, 'This is now a style')
                  if (r) load(style)
                }}
              >
                MAKE IT A STYLE
              </Btn>
            )
          )}
        </Section>
      )}

      {d && i.is_template && (
        <>
          <Section
            title="SIZES & COLOURS OF THIS STYLE"
            sub="GOODS_SERVICES.VARIANT_AXIS"
            right={
              w && (
                <>
                  <Btn small onClick={() => setAxes(a => [...a, { axis: '', scale: '', label: '', values: [] }])}>
                    + ADD AXIS
                  </Btn>
                  <Btn
                    small
                    disabled={busy}
                    onClick={async () => {
                      const r = await call(
                        'fn_itemx_axes_save',
                        { p_item: style, p_axes: axes.filter(a => a.axis) },
                        'Sizes and colours saved',
                      )
                      if (r) load(style)
                    }}
                  >
                    SAVE
                  </Btn>
                  <Btn
                    small
                    disabled={busy || axes.length === 0}
                    onClick={async () => {
                      const r = await call('fn_itemx_generate_variants', { p_item: style }, 'Variants created')
                      if (r) {
                        flash(`${(r as Any).created} variants created`)
                        load(style)
                      }
                    }}
                  >
                    CREATE ALL VARIANTS
                  </Btn>
                </>
              )
            }
          >
            {axes.length === 0 ? (
              <div style={lab}>ADD AN AXIS SUCH AS COLOUR AND SIZE</div>
            ) : (
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead>
                  <tr>
                    <Th>AXIS</Th>
                    <Th>LIST</Th>
                    <Th>VALUES USED (NONE TICKED = ALL)</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {axes.map((a, k) => {
                    const sc = scales.find(x => x.code === a.scale)
                    const set = (x: Partial<Axis>) => setAxes(xs => xs.map((y, j) => (j === k ? { ...y, ...x } : y)))
                    return (
                      <tr key={k}>
                        <Td style={{ width: 160 }}>
                          <Input
                            value={a.axis}
                            disabled={!w}
                            placeholder="SIZE"
                            onChange={e =>
                              set({
                                axis: e.target.value
                                  .toUpperCase()
                                  .replace(/[^A-Z0-9_]/g, '')
                                  .slice(0, 20),
                              })
                            }
                          />
                        </Td>
                        <Td style={{ width: 220 }}>
                          <Select
                            value={a.scale}
                            style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                            onChange={(v: string) => {
                              const x = scales.find(z => z.code === v)
                              set({ scale: v, values: [], axis: a.axis || (x ? x.kind : '') })
                            }}
                            options={[
                              { value: '', label: '—' },
                              ...scales
                                .filter(x => x.active)
                                .map(x => ({ value: x.code, label: `${x.code} · ${x.name}` })),
                            ]}
                          />
                        </Td>
                        <Td>
                          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                            {((sc?.values || []) as Any[])
                              .filter(v => v.active)
                              .map(v => (
                                <Check
                                  key={v.value_code}
                                  label={v.value_code}
                                  checked={a.values.includes(v.value_code)}
                                  disabled={!w}
                                  onChange={on =>
                                    set({
                                      values: on
                                        ? [...a.values, v.value_code]
                                        : a.values.filter((x: string) => x !== v.value_code),
                                    })
                                  }
                                />
                              ))}
                          </div>
                        </Td>
                        <Td>
                          {w && (
                            <Btn
                              small
                              variant="ghost"
                              color="#FB7185"
                              onClick={() => setAxes(xs => xs.filter((_, j) => j !== k))}
                            >
                              REMOVE
                            </Btn>
                          )}
                        </Td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
            <div style={{ ...lab, marginTop: 8 }}>
              {`CODES ARE STYLE-VALUE-VALUE, E.G. ${style}-RED-M · EXISTING VARIANTS ARE KEPT · NEW VARIANTS START AS DRAFT`}
            </div>
          </Section>

          <Section title="VARIANTS" sub={`${(packs.variants || []).length}`}>
            {(packs.variants || []).length === 0 ? (
              <div style={lab}>NONE YET</div>
            ) : (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(packs.variants as Any[]).map(v => (
                  <Link
                    key={v.code}
                    href={`/admin/goods&services/setup?item=${encodeURIComponent(v.code)}`}
                    style={{
                      fontFamily: mono,
                      fontSize: 11,
                      padding: '3px 7px',
                      borderRadius: 4,
                      border: `1px solid ${C.border}`,
                      color: C.text,
                      textDecoration: 'none',
                    }}
                  >
                    {v.code} <span style={{ color: C.faint }}>{v.status}</span>
                  </Link>
                ))}
              </div>
            )}
          </Section>

          <Section
            title="SIZE RATIO PACKS (PREPACKS)"
            sub="GOODS_SERVICES.SIZE_PACK · E.G. S1 M2 L2 XL1 IN ONE CARTON"
            right={
              w &&
              (packs.variants || []).length > 0 && (
                <Btn small onClick={() => setPackEdit(asRow({ parent: style, lines: [] }))}>
                  + NEW PACK
                </Btn>
              )
            }
          >
            {(packs.packs || []).length === 0 ? (
              <div style={lab}>NO PACKS</div>
            ) : (
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead>
                  <tr>
                    <Th>PACK</Th>
                    <Th>NAME</Th>
                    <Th>MIX</Th>
                    <Th>UNITS</Th>
                    <Th>PACK GOODS</Th>
                  </tr>
                </thead>
                <tbody>
                  {(packs.packs as Any[]).map(x => (
                    <tr
                      key={x.code}
                      onClick={() => w && setPackEdit({ ...x, parent: style })}
                      style={{ cursor: w ? 'pointer' : 'default' }}
                    >
                      <Td style={{ fontFamily: mono, color: C.text }}>{x.code}</Td>
                      <Td style={{ fontFamily: exo }}>{x.name}</Td>
                      <Td style={{ fontFamily: mono, fontSize: 11 }}>
                        {((x.lines || []) as Any[]).map(l => `${l.code.replace(style + '-', '')}×${l.qty}`).join('  ')}
                      </Td>
                      <Td style={{ fontFamily: mono }}>{fmt(x.units)}</Td>
                      <Td style={{ fontFamily: mono }}>{x.pack_item || '—'}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>

          <SizeQtySection
            recipeId={recipeId}
            style={style}
            meta={meta}
            supabase={supabase}
            tenant={tenant}
            flash={flash}
          />
        </>
      )}

      {scaleEdit && (
        <ScaleDrawer
          row={scaleEdit}
          meta={meta}
          supabase={supabase}
          tenant={tenant}
          flash={flash}
          onClose={() => setScaleEdit(null)}
          onSaved={() => {
            setScaleEdit(null)
            reloadMeta()
          }}
        />
      )}
      {packEdit && (
        <PackDrawer
          row={packEdit}
          variants={packs.variants || []}
          supabase={supabase}
          tenant={tenant}
          flash={flash}
          onClose={() => setPackEdit(null)}
          onSaved={() => {
            setPackEdit(null)
            load(style)
          }}
        />
      )}
    </div>
  )
}

function SizeQtySection({
  recipeId,
  style,
  meta,
  supabase,
  tenant,
  flash,
}: {
  recipeId: number | null
  style: string
  meta: Any
  supabase: Db
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
}) {
  const [d, setD] = useState<Any | null>(null)
  const [lines, setLines] = useState<Any[]>([])
  const [busy, setBusy] = useState(false)
  const flashRef = useRef(flash)
  flashRef.current = flash
  useEffect(() => {
    if (!recipeId) {
      setD(null)
      return
    }
    itemxSizeQtyGet(supabase, { p_tenant: tenant, p_recipe_id: recipeId }).then(({ data, error }) => {
      if (error) {
        flashRef.current(errMsg(error), false)
        return
      }
      setD(data)
      setLines(
        ((data.lines || []) as Any[]).map(l => ({
          ...l,
          axis: s(l.axis),
          by: Object.fromEntries(Object.entries(l.by || {}).map(([k, v]) => [k, s(v)])),
        })),
      )
    })
  }, [recipeId, supabase, tenant])
  const w = !!meta.can_write && d?.status === 'DRAFT'
  async function save() {
    setBusy(true)
    const { data, error } = await itemxSizeQtySave(supabase, {
      p_tenant: tenant,
      p_recipe_id: recipeId,
      p_lines: lines
        .filter(l => l.axis)
        .map(l => ({
          line_no: l.line_no,
          axis: l.axis,
          by: Object.fromEntries(
            Object.entries(l.by)
              .filter(([, v]) => v !== '')
              .map(([k, v]) => [k, Number(v)]),
          ),
        })),
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    setD(data)
    flash('Quantities by size saved')
  }
  const axes = (d?.axes || []) as Any[]
  return (
    <Section
      title="RECIPE QUANTITIES BY SIZE"
      sub="GOODS_SERVICES.RECIPE_LINE_VARIANT_QTY · EMPTY = THE LINE'S NORMAL QUANTITY"
      right={
        w && (
          <Btn small disabled={busy} onClick={save}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        )
      }
    >
      {!recipeId ? (
        <div style={lab}>
          THIS STYLE HAS NO RECIPE YET ·{' '}
          <Link href="/admin/goods&services/recipes" style={{ color: '#38BDF8' }}>
            ADD ONE IN RECIPES (BOM)
          </Link>
        </div>
      ) : !d ? (
        <div style={lab}>LOADING…</div>
      ) : (
        <>
          {d.status !== 'DRAFT' && (
            <div style={{ ...lab, marginBottom: 8 }}>THE RECIPE IS {d.status} · ONLY A DRAFT VERSION CAN CHANGE</div>
          )}
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <Th>LINE</Th>
                <Th>COMPONENT</Th>
                <Th>NORMAL QTY</Th>
                <Th>VARIES BY</Th>
                <Th>QUANTITY PER VALUE</Th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, k) => {
                const ax = axes.find(a => a.axis === l.axis)
                const set = (x: Partial<Any>) => setLines(xs => xs.map((y, j) => (j === k ? { ...y, ...x } : y)))
                return (
                  <tr key={l.line_no}>
                    <Td style={{ fontFamily: mono }}>{l.line_no}</Td>
                    <Td style={{ fontFamily: mono, color: C.text }}>
                      {l.component} <span style={{ fontFamily: exo, color: C.sec }}>{l.name}</span>
                    </Td>
                    <Td style={{ fontFamily: mono }}>
                      {fmt(l.qty)} {l.uom}
                    </Td>
                    <Td style={{ width: 150 }}>
                      <Select
                        value={l.axis}
                        style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                        onChange={(v: string) => set({ axis: v, by: {} })}
                        options={[{ value: '', label: '—' }, ...axes.map(a => ({ value: a.axis, label: a.axis }))]}
                      />
                    </Td>
                    <Td>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {(ax?.values || [])
                          .map(v => s(v))
                          .map(v => (
                            <label key={v} style={{ ...lab, display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                              {v}
                              <input
                                type="number"
                                value={s(l.by[v])}
                                disabled={!w}
                                placeholder={s(l.qty)}
                                onChange={e => set({ by: { ...l.by, [v]: e.target.value } })}
                                style={{ ...inp, width: 80 }}
                              />
                            </label>
                          ))}
                      </div>
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}
      <div style={{ ...lab, marginTop: 8 }}>
        EXPLODING A VARIANT ({style}-…) USES ITS SIZE'S QUANTITY AND PICKS THE MATCHING COLOUR OF "ANY COLOUR"
        COMPONENTS
      </div>
    </Section>
  )
}

function ScaleDrawer({
  row,
  meta,
  supabase,
  tenant,
  flash,
  onClose,
  onSaved,
}: {
  row: Any
  meta: Any
  supabase: Db
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row.code
  const [f, setF] = useState<Any>({
    code: s(row.code),
    kind: s(row.kind) || 'SIZE',
    name: s(row.name),
    name_ar: s(row.name_ar),
    active: row.active !== false,
  } as Any)
  const [vals, setVals] = useState<Any[]>(
    ((row.values || []) as Any[])
      .filter(v => v.active)
      .map(v =>
        asRow({
          value_code: v.value_code,
          label_en: s(v.label_en),
          label_ar: s(v.label_ar),
          color_hex: s(v.color_hex),
          pantone: s(v.pantone),
        }),
      ),
  )
  const [busy, setBusy] = useState(false)
  const w = !!meta.can_write
  const up = (x: Partial<Any>) => setF(v => ({ ...v, ...x }))
  async function save() {
    setBusy(true)
    const { error } = await itemxScaleSave(supabase, {
      p_tenant: tenant,
      p_s: { ...f, values: vals.map((v, k) => ({ ...v, sort_order: k + 1 })) },
      p_is_new: isNew,
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(isNew ? 'List added' : 'List saved')
    onSaved()
  }
  async function remove() {
    setBusy(true)
    const { error } = await itemxScaleRemove(supabase, { p_tenant: tenant, p_code: row.code })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('List removed')
    onSaved()
  }
  const move = (k: number, dir: number) =>
    setVals(xs => {
      const a = [...xs]
      const j = k + dir
      if (j < 0 || j >= a.length) return a
      ;[a[k], a[j]] = [a[j], a[k]]
      return a
    })
  return (
    <Drawer
      open
      onClose={onClose}
      width={720}
      kicker="SIZE RUNS & COLOUR LISTS"
      title={isNew ? 'New list' : row.code}
      footer={
        <>
          {!isNew && w && (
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
      <div style={grid(2)}>
        {isNew ? (
          <Field label="LIST CODE" required>
            <Input
              value={f.code}
              onChange={e =>
                up({
                  code: e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9_]/g, '')
                    .slice(0, 20),
                })
              }
              placeholder="e.g. SIZE_ALPHA"
            />
          </Field>
        ) : (
          <div />
        )}
        <Field label="KIND">
          <Select
            value={f.kind}
            style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
            onChange={(v: string) => up({ kind: v })}
            options={opt(AXIS_KINDS)}
          />
        </Field>
        <Field label="NAME" required>
          <Input value={f.name} disabled={!w} onChange={e => up({ name: e.target.value })} />
        </Field>
        <Field label="NAME (ARABIC)">
          <Input value={f.name_ar} disabled={!w} dir="rtl" onChange={e => up({ name_ar: e.target.value })} />
        </Field>
      </div>
      <div style={{ ...lab, margin: '12px 0 6px' }}>VALUES, IN ORDER</div>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            <Th>CODE</Th>
            <Th>LABEL</Th>
            <Th>LABEL (ARABIC)</Th>
            {f.kind === 'COLOUR' && (
              <>
                <Th>COLOUR</Th>
                <Th>PANTONE</Th>
              </>
            )}
            <Th />
          </tr>
        </thead>
        <tbody>
          {vals.map((v, k) => {
            const set = (x: Partial<Any>) => setVals(xs => xs.map((y, j) => (j === k ? { ...y, ...x } : y)))
            return (
              <tr key={k}>
                <Td style={{ width: 110 }}>
                  <Input
                    value={v.value_code}
                    disabled={!w}
                    onChange={e =>
                      set({
                        value_code: e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9._/]/g, '')
                          .slice(0, 20),
                      })
                    }
                  />
                </Td>
                <Td>
                  <Input value={v.label_en} disabled={!w} onChange={e => set({ label_en: e.target.value })} />
                </Td>
                <Td>
                  <Input value={v.label_ar} disabled={!w} dir="rtl" onChange={e => set({ label_ar: e.target.value })} />
                </Td>
                {f.kind === 'COLOUR' && (
                  <>
                    <Td style={{ width: 70 }}>
                      <input
                        type="color"
                        value={v.color_hex || '#000000'}
                        disabled={!w}
                        onChange={e => set({ color_hex: e.target.value.toUpperCase() })}
                      />
                    </Td>
                    <Td style={{ width: 120 }}>
                      <Input value={v.pantone} disabled={!w} onChange={e => set({ pantone: e.target.value })} />
                    </Td>
                  </>
                )}
                <Td style={{ whiteSpace: 'nowrap' }}>
                  {w && (
                    <>
                      <Btn small variant="ghost" onClick={() => move(k, -1)}>
                        ↑
                      </Btn>
                      <Btn small variant="ghost" onClick={() => move(k, 1)}>
                        ↓
                      </Btn>
                      <Btn
                        small
                        variant="ghost"
                        color="#FB7185"
                        onClick={() => setVals(xs => xs.filter((_, j) => j !== k))}
                      >
                        REMOVE
                      </Btn>
                    </>
                  )}
                </Td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {w && (
        <div style={{ marginTop: 8 }}>
          <Btn
            small
            onClick={() =>
              setVals(xs => [...xs, { value_code: '', label_en: '', label_ar: '', color_hex: '', pantone: '' } as Any])
            }
          >
            + ADD VALUE
          </Btn>
        </div>
      )}
      <div style={{ ...lab, marginTop: 8 }}>
        A VALUE ALREADY USED BY A STYLE IS KEPT BUT HIDDEN WHEN YOU REMOVE IT HERE
      </div>
    </Drawer>
  )
}

function PackDrawer({
  row,
  variants,
  supabase,
  tenant,
  flash,
  onClose,
  onSaved,
}: {
  row: Any
  variants: Any[]
  supabase: Db
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row.code
  const [f, setF] = useState<Any>({
    code: s(row.code),
    parent: row.parent,
    name: s(row.name),
    name_ar: s(row.name_ar),
    pack_item: s(row.pack_item),
    active: row.active !== false,
  } as Any)
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(((row.lines || []) as Any[]).map(l => [l.code, s(l.qty)])),
  )
  const [busy, setBusy] = useState(false)
  const up = (x: Partial<Any>) => setF(v => ({ ...v, ...x }))
  const total = Object.values(qty).reduce((a, b) => a + (Number(b) || 0), 0)
  async function save() {
    setBusy(true)
    const { error } = await itemxPackSave(supabase, {
      p_tenant: tenant,
      p_pack: {
        ...f,
        lines: Object.entries(qty)
          .filter(([, v]) => Number(v) > 0)
          .map(([code, v]) => ({ code, qty: Number(v) })),
      },
      p_is_new: isNew,
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Pack saved')
    onSaved()
  }
  async function remove() {
    setBusy(true)
    const { error } = await itemxPackRemove(supabase, { p_tenant: tenant, p_code: row.code })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Pack removed')
    onSaved()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width={640}
      kicker={`SIZE RATIO PACKS · ${row.parent}`}
      title={isNew ? 'New pack' : row.code}
      footer={
        <>
          {!isNew && (
            <Btn variant="ghost" color="#FB7185" onClick={remove} disabled={busy}>
              REMOVE
            </Btn>
          )}
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !f.code.trim() || !f.name.trim() || total === 0} onClick={save}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      <div style={grid(2)}>
        {isNew ? (
          <Field label="PACK CODE" required>
            <Input
              value={f.code}
              onChange={e => up({ code: codeOf(e.target.value) })}
              placeholder={`e.g. ${row.parent}-PP6`}
            />
          </Field>
        ) : (
          <div />
        )}
        <Field label="PACK GOODS (OPTIONAL)">
          <Search
            rpc="fn_itemx_item_search"
            supabase={supabase}
            tenant={tenant}
            value={f.pack_item}
            onPick={h => up({ pack_item: h.code })}
            keyOf={h => h.code}
            render={h => (
              <>
                <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.code}</span>
                <span style={{ fontFamily: exo, color: C.sec, fontSize: 12, flex: 1 }}>{h.name}</span>
              </>
            )}
          />
        </Field>
        <Field label="NAME" required>
          <Input value={f.name} onChange={e => up({ name: e.target.value })} />
        </Field>
        <Field label="NAME (ARABIC)">
          <Input value={f.name_ar} dir="rtl" onChange={e => up({ name_ar: e.target.value })} />
        </Field>
      </div>
      <div style={{ ...lab, margin: '12px 0 6px' }}>
        UNITS OF EACH VARIANT IN ONE PACK · TOTAL <span style={{ color: C.text }}>{total}</span>
      </div>
      <div style={grid(4)}>
        {variants.map(v => (
          <label key={v.code} style={{ ...lab, display: 'grid', gap: 4 }}>
            {v.code.replace(row.parent + '-', '')}
            <input
              type="number"
              min={0}
              value={qty[v.code] || ''}
              onChange={e => setQty(q => ({ ...q, [v.code]: e.target.value }))}
              style={inp}
            />
          </label>
        ))}
      </div>
    </Drawer>
  )
}
