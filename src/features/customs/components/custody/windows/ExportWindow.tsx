'use client'
import type { CustodyM } from '../../../hooks/useCustody'
import { C, Btn, Drawer } from '@/shared/ui/kit'
import { type Row, dt, qty } from '../../../lib/custody'
import { Heading, allocTable, linesTable, note } from '../custody-tables'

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
          {canEdit &&
            view &&
            view.kind !== 'REVERSAL' &&
            !(homeV.consumptions || []).find((c: Row) => c.consumption_id === view.consumption_id)?.reversed && (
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
          {note(
            `${qty(view.qty)} ${view.uom} · ${dt(view.as_of)} · ${(view.scheme_codes || []).join(', ')} · RECIPE ${view.recipe_id} V${view.recipe_version}${view.kind === 'REVERSAL' ? ` · REVERSAL OF #${view.reverses_id}` : ''}`,
          )}
          <Heading top={10}>LOTS TAKEN FROM CUSTODY</Heading>
          {allocTable(view.allocations || [])}
          <Heading>ALL LEVELS</Heading>
          {linesTable(view.lines || [], false)}
        </>
      )}
    </Drawer>
  )
}
