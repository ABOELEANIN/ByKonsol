'use client'

import { useState, useEffect, useRef } from 'react'
import { bomItemSearch, recipeGet, recipeSave, recipeStatus, recipeNewVersion, bomExplode } from '../data/items'
import { mono, C, exo, Badge, errMsg, Drawer, Btn, Field, Input, Th, Select, Td } from '@/shared/ui/kit'
import { itemDisplayName } from '@/shared/lib/itemName'
import { todayIso } from '@/shared/lib/format'
import { KIND_COLOR, lab, s, num, STATUS_COLOR, LOSS_LABEL, fmt } from './recipesShared'
import type { Any, Meta } from './recipesShared'
import type { Db } from '@/infra/supabase/types'

export function ItemPick({
  supabase,
  tenant,
  value,
  onPick,
  disabled,
  madeOnly,
}: {
  supabase: Db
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
      const { data } = await bomItemSearch(supabase, { p_tenant: tenant, p_q: q.trim(), p_limit: 12 })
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

export type Line = {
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

export const blankLine = (): Line => ({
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

export function RecipeDrawer({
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
  supabase: Db
  flash: (m: string, ok?: boolean) => void
  tenant: string | null
  onClose: () => void
  onChanged: (id?: number | null) => void
}) {
  const [h, setH] = useState<Any>(
    () =>
      ({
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
      }) as Any,
  )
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
    recipeGet(supabase, { p_tenant: tenant, p_recipe_id: id }).then(({ data, error }) => {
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
      } as Any)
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
  const up = (p: Partial<Any>) => setH(x => ({ ...x, ...p }))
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
    if (!h.item_code.trim()) return 'Pick the goods this bill of material makes'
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
    const { data, error } = await recipeSave(supabase, { p_tenant: tenant, p_recipe: payload() })
    if (error) {
      setBusy(false)
      return flash(errMsg(error), false)
    }
    const rid = Number((data as Any)?.recipe_id)
    if (then === 'APPROVE') {
      const r2 = await recipeStatus(supabase, { p_tenant: tenant, p_recipe_id: rid, p_action: 'APPROVE' })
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
    const { error } = await recipeStatus(supabase, { p_tenant: tenant, p_recipe_id: id, p_action: action })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(action === 'DELETE' ? 'Draft deleted' : 'Bill of material retired')
    onChanged(action === 'DELETE' ? null : id)
  }
  async function newVersion() {
    setBusy(true)
    const { data, error } = await recipeNewVersion(supabase, { p_tenant: tenant, p_recipe_id: id })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('New draft version made')
    onChanged(Number((data as Any)?.recipe_id))
  }
  async function explode() {
    const { data, error } = await bomExplode(supabase, {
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
        <Field label="GOODS MADE" required>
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
              onChange={e => up({ base_qty: e.target.value })}
            />
            <span style={lab}>{h.uom}</span>
          </div>
        </Field>
        <Field label="ALTERNATIVE">
          <Input
            value={h.alternative}
            disabled={!edit || id !== null}
            inputMode="numeric"
            onChange={e => up({ alternative: e.target.value })}
          />
        </Field>
        <Field label="EFFECTIVE FROM" required>
          <Input
            type="date"
            value={h.effective_from}
            disabled={!edit}
            onChange={e => up({ effective_from: e.target.value })}
          />
        </Field>
        <Field label="EFFECTIVE TO">
          <Input
            type="date"
            value={h.effective_to}
            disabled={!edit}
            onChange={e => up({ effective_to: e.target.value })}
          />
        </Field>
      </div>
      <Field label="NOTE">
        <Input value={h.note} disabled={!edit} onChange={e => up({ note: e.target.value })} />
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
                    onChange={e => setLine(i, { qty: e.target.value })}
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
                        onChange={e =>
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
                    onChange={e => setLine(i, { alt_group: e.target.value.toUpperCase() })}
                    style={{ width: 100 }}
                  />
                </td>
                <td style={{ ...cell, width: 70 }}>
                  <Input
                    value={l.alt_priority}
                    disabled={!edit || !l.alt_group}
                    inputMode="numeric"
                    onChange={e => setLine(i, { alt_priority: e.target.value })}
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
        NEEDED = QTY ÷ (1 − TOTAL LOSS %) · A SUBSTITUTE GROUP USES ONLY ONE OF ITS GOODS, THE LOWEST PRIORITY FIRST
      </div>

      {id !== null && h.item_code && (
        <div style={{ marginTop: 16, borderTop: `1px solid ${C.border}`, paddingTop: 12 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ ...lab, alignSelf: 'center' }}>ALL LEVELS</div>
            <Field label="QTY TO MAKE">
              <Input
                value={exQty}
                inputMode="decimal"
                onChange={e => setExQty(e.target.value)}
                style={{ width: 110 }}
              />
            </Field>
            <Field label="ON DATE">
              <Input type="date" value={exDate} onChange={e => setExDate(e.target.value)} />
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
                      <Th>GOODS/SERVICE</Th>
                      <Th>TYPE</Th>
                      <Th>NEEDED</Th>
                      <Th>LOSS</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {(ex.rows as Any[]).map((r, i) => (
                      <tr key={i}>
                        <Td style={{ whiteSpace: 'nowrap' }}>
                          <span style={{ paddingLeft: Number(r.depth) * 18, fontFamily: mono, color: C.text }}>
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
                      <Th>GOODS/SERVICE</Th>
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
