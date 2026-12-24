'use client'
import type { CustodyM } from '../../../hooks/useCustody'
import { C, Btn, Drawer } from '@/shared/ui/kit'
import { type Row, dt, qty } from '../../../lib/custody'
import { Heading, allocTable, linesTable, note } from '../custody-tables'

/** A reversal is not reversed, nor what was reversed already. */
const canReverse = (view: Row | null | undefined, all: Row[] | null | undefined): view is Row =>
  !!view && view.kind !== 'REVERSAL' && !(all || []).find(c => c.consumption_id === view.consumption_id)?.reversed

const factsOf = (v: Row) =>
  `${qty(v.qty)} ${v.uom} · ${dt(v.as_of)} · ${(v.scheme_codes || []).join(', ')} · RECIPE ${v.recipe_id} V${v.recipe_version}${v.kind === 'REVERSAL' ? ` · REVERSAL OF #${v.reverses_id}` : ''}`

/** A saved export consumption, which can be reversed. */
export function ExportWindow({ m }: { m: CustodyM }) {
  const { view, setView, busy, canEdit, homeV, reverse } = m
  return (
    <Drawer
      open={!!view}
      onClose={() => setView(null)}
      kicker="EXPORT CONSUMPTION"
      title={view ? `#${view.consumption_id} · ${view.output_item}` : ''}
      width={1100}
      footer={
        <>
          <span style={{ flex: 1 }} />
          {canEdit && canReverse(view, homeV.consumptions) && (
            <Btn variant="ghost" color="#EF4444" disabled={busy} onClick={() => reverse(Number(view.consumption_id))}>
              REVERSE
            </Btn>
          )}
          <Btn variant="ghost" color={C.muted} onClick={() => setView(null)}>
            CLOSE
          </Btn>
        </>
      }
    >
      {view && (
        <>
          {note(factsOf(view))}
          <Heading top={10}>LOTS TAKEN FROM CUSTODY</Heading>
          {allocTable(view.allocations || [])}
          <Heading>ALL LEVELS</Heading>
          {linesTable(view.lines || [], false)}
        </>
      )}
    </Drawer>
  )
}
