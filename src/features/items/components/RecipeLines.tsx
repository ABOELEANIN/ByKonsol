'use client'

import { mono, C, exo, Badge, Btn, Input, Th, Select } from '@/shared/ui/kit'
import { itemDisplayName } from '@/shared/lib/itemName'
import { blankLine, totalLoss, type Line } from '../lib/recipeRules'
import { ItemPick } from './ItemPick'
import { KIND_COLOR, lab, s, LOSS_LABEL, fmt } from './recipesShared'
import type { RecipeModel } from './useRecipe'

const cell = { padding: '4px 6px', borderBottom: `1px solid ${C.border}`, verticalAlign: 'top' } as const

type LineProps = { m: RecipeModel; l: Line; i: number }

function LineComponent({ m, l, i }: LineProps) {
  const { supabase, tenant, setLine, edit } = m
  return (
    <>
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
        dir="auto"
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
    </>
  )
}

/** The losses of one line, each class once. */
function LineLosses({ m, l, i }: LineProps) {
  const { meta, setLine, edit } = m
  return (
    <>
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
    </>
  )
}

function LineRow({ m, l, i }: LineProps) {
  const { setLine, setLines, edit } = m
  return (
    <tr>
      <td style={{ ...cell, fontFamily: mono, color: C.faint }}>{(i + 1) * 10}</td>
      <td style={{ ...cell, minWidth: 220 }}>
        <LineComponent m={m} l={l} i={i} />
      </td>
      <td style={cell}>{l.type_code && <Badge color={KIND_COLOR[l.kind] || C.muted}>{l.type_code}</Badge>}</td>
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
        <LineLosses m={m} l={l} i={i} />
      </td>
      <td
        style={{
          ...cell,
          fontFamily: mono,
          color: totalLoss(l) >= 100 ? '#FB7185' : C.text,
          whiteSpace: 'nowrap',
        }}
      >
        {fmt(totalLoss(l))} %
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
  )
}

/** What goes into the base quantity. */
export function RecipeLines({ m }: { m: RecipeModel }) {
  const { lines, setLines, edit } = m
  return (
    <>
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
              <LineRow key={i} m={m} l={l} i={i} />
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
    </>
  )
}
