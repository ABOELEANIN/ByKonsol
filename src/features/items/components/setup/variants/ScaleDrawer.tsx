'use client'
import { useState, type Dispatch, type SetStateAction } from 'react'
import { shownText } from '@/infra/i18n/shown'
import { Btn, C, Drawer, Field, Input, Select, Td, Th, errMsg } from '@/shared/ui/kit'
import { itemxScaleRemove, itemxScaleSave } from '../../../data/items'
import { axisCode, moved, valueCode } from '../../../lib/variants'
import { asRow, AXIS_KINDS, grid, lab, opt, s, type Any, type P } from '../shared'

const valuesOf = (row: Any): Any[] =>
  ((row.values || []) as Any[])
    .filter(v => v.active)
    .map(v =>
      asRow({
        value_code: v.value_code,
        label_en: shownText(s(v.label_en), s(v.label_ar)),
        label_ar: s(v.label_ar),
        color_hex: s(v.color_hex),
        pantone: s(v.pantone),
      }),
    )

function ValueRow({
  v,
  w,
  colour,
  set,
  onMove,
  onRemove,
}: {
  v: Any
  w: boolean
  colour: boolean
  set: (x: Partial<Any>) => void
  onMove: (dir: number) => void
  onRemove: () => void
}) {
  return (
    <tr>
      <Td style={{ width: 110 }}>
        <Input value={v.value_code} disabled={!w} onChange={e => set({ value_code: valueCode(e.target.value) })} />
      </Td>
      <Td>
        <Input value={v.label_en} disabled={!w} onChange={e => set({ label_en: e.target.value })} />
      </Td>
      {colour && (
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
            <Btn small variant="ghost" onClick={() => onMove(-1)}>
              ↑
            </Btn>
            <Btn small variant="ghost" onClick={() => onMove(1)}>
              ↓
            </Btn>
            <Btn small variant="ghost" color="#FB7185" onClick={onRemove}>
              REMOVE
            </Btn>
          </>
        )}
      </Td>
    </tr>
  )
}

function ValuesTable({
  vals,
  setVals,
  w,
  colour,
}: {
  vals: Any[]
  setVals: Dispatch<SetStateAction<Any[]>>
  w: boolean
  colour: boolean
}) {
  return (
    <table style={{ borderCollapse: 'collapse', width: '100%' }}>
      <thead>
        <tr>
          <Th>CODE</Th>
          <Th>LABEL</Th>
          {colour && (
            <>
              <Th>COLOUR</Th>
              <Th>PANTONE</Th>
            </>
          )}
          <Th />
        </tr>
      </thead>
      <tbody>
        {vals.map((v, k) => (
          <ValueRow
            key={k}
            {...{ v, w, colour }}
            set={x => setVals(xs => xs.map((y, j) => (j === k ? { ...y, ...x } : y)))}
            onMove={dir => setVals(xs => moved(xs, k, dir))}
            onRemove={() => setVals(xs => xs.filter((_, j) => j !== k))}
          />
        ))}
      </tbody>
    </table>
  )
}

/** The window of one list of sizes or colours */
export function ScaleDrawer({
  row,
  meta,
  supabase,
  tenant,
  flash,
  onClose,
  onSaved,
}: {
  row: Any
  onClose: () => void
  onSaved: () => void
} & Pick<P, 'meta' | 'supabase' | 'tenant' | 'flash'>) {
  const isNew = !row.code
  const [f, setF] = useState<Any>({
    code: s(row.code),
    kind: s(row.kind) || 'SIZE',
    name: shownText(s(row.name), s(row.name_ar)),
    name_ar: s(row.name_ar),
    active: row.active !== false,
  } as Any)
  const [vals, setVals] = useState(() => valuesOf(row))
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
                  code: axisCode(e.target.value),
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
      </div>
      <div style={{ ...lab, margin: '12px 0 6px' }}>VALUES, IN ORDER</div>
      <ValuesTable {...{ vals, setVals, w }} colour={f.kind === 'COLOUR'} />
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
