'use client'
import Link from '@/shared/lib/nav'
import { useEffect, useReducer, useRef, useState } from 'react'
import { Waiting } from '@/shared/ui/NoAnswer'
import { Btn, C, Select, Td, Th, errMsg, exo, mono } from '@/shared/ui/kit'
import { itemxSizeQtyGet, itemxSizeQtySave } from '../../../data/items'
import { sizeQuantities } from '../../../lib/variants'
import { fmt, inp, lab, s, Section, type Any, type P } from '../shared'

const linesOf = (d: Any): Any[] =>
  (d.lines || []).map(l => ({
    ...l,
    axis: s(l.axis),
    by: Object.fromEntries(Object.entries(l.by || {}).map(([k, v]) => [k, s(v)])),
  }))

function LineRow({ l, axes, w, set }: { l: Any; axes: Any[]; w: boolean; set: (x: Partial<Any>) => void }) {
  const values = axes.find(a => a.axis === l.axis)?.values
  return (
    <tr>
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
          disabled={!w}
          onChange={(v: string) => set({ axis: v, by: {} })}
          options={[{ value: '', label: '—' }, ...axes.map(a => ({ value: a.axis, label: a.axis }))]}
        />
      </Td>
      <Td>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(values || [])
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
}

/** What each line of the recipe needs per size, where it is not the same for all */
export function SizeQtySection({
  recipeId,
  version,
  style,
  meta,
  supabase,
  tenant,
  flash,
}: {
  recipeId: number | null
  /** Changes when the style was saved, because its sizes may be other ones now */
  version: number
  style: string
} & Pick<P, 'meta' | 'supabase' | 'tenant' | 'flash'>) {
  const [d, setD] = useState<Any | null>(null)
  const [lines, setLines] = useState<Any[]>([])
  const [busy, setBusy] = useState(false)
  const shown = useRef<number | null>(null)
  const [why, setWhy] = useState('')
  const [round, again] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    if (recipeId !== shown.current) setD(null)
    if (!recipeId) return
    let live = true
    itemxSizeQtyGet(supabase, { p_tenant: tenant, p_recipe_id: recipeId }).then(({ data, error }) => {
      if (!live) return
      setWhy(error ? errMsg(error) : '')
      if (error) return
      setD(data)
      // the same recipe again: quantities typed and not saved yet stay
      if (shown.current !== recipeId) setLines(linesOf(data))
      shown.current = recipeId
    })
    return () => {
      live = false
    }
  }, [recipeId, version, round, supabase, tenant])
  const w = !!meta.can_write && d?.status === 'DRAFT'
  async function save() {
    setBusy(true)
    const { data, error } = await itemxSizeQtySave(supabase, {
      p_tenant: tenant,
      p_recipe_id: recipeId,
      p_lines: sizeQuantities(lines),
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
          <Link href="/admin/goods&services/recipes" style={{ color: '#129AF1' }}>
            ADD ONE IN RECIPES (BOM)
          </Link>
        </div>
      ) : !d ? (
        <Waiting why={why} again={again} />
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
              {lines.map((l, k) => (
                <LineRow
                  key={l.line_no}
                  {...{ l, axes, w }}
                  set={x => setLines(xs => xs.map((y, j) => (j === k ? { ...y, ...x } : y)))}
                />
              ))}
            </tbody>
          </table>
        </>
      )}
      <div style={{ ...lab, marginTop: 8 }}>
        {`EXPLODING A VARIANT (${style}-…) USES ITS SIZE'S QUANTITY AND PICKS THE MATCHING COLOUR OF "ANY COLOUR" COMPONENTS`}
      </div>
    </Section>
  )
}
