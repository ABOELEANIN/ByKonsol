'use client'
/**
 * TableKit — gives every table in the portal:
 *  - column moving (drag a column header onto another, or use ↑ ↓ in the column chooser)
 *  - column resizing (drag the line between two column headers)
 *  - sorting (click a column header: up, down, and then as the page had it)
 *  - a column chooser with the font size (the "⚙ COLUMNS" button shown on the table's top-right corner when the pointer is over it)
 *
 * It never adds, removes or moves elements that React renders. It only tags each table with a data attribute,
 * listens to pointer events on header cells, writes one stylesheet (hide / width / order by column position), and gives the rows
 * of a sorted table an `order` (useSorting.ts).
 * A table keeps its normal layout until someone moves or resizes a column; then its rows switch to fixed-width
 * flex rows so the chosen order and widths apply to every row.
 *
 * Choices are saved to each person's account (and cached in this browser), by page and by the table's column names,
 * so they follow the person to any device. A table nobody has changed shows its default layout, which the
 * Portal Super Admin sets for every company; he can also reset everyone's saved layouts to the defaults.
 */
import { useCallback, useMemo } from 'react'
import dynamic from 'next/dynamic'
import { usePathname } from '@/shared/lib/nav'
import { layoutCss } from '@/shared/lib/tableLayout'
import { btn } from './table/look'
import { useLayouts } from './table/useLayouts'
import { usePhoneCards } from './table/usePhoneCards'
import { useSorting } from './table/useSorting'
import { useTables } from './table/useTables'
import { useTableUnderPointer } from './table/useTableUnderPointer'

// loaded when somebody opens it: every page has this kit
const ColumnChooser = dynamic(() => import('./table/ColumnChooser').then(m => m.ColumnChooser), { ssr: false })

type ButtonProps = { labels: number; hidden: number; byDefault: boolean; open: boolean; onClick: () => void }
function ColumnsButton({ labels, hidden, byDefault, open, onClick }: ButtonProps) {
  return (
    <button
      type="button"
      style={{ ...btn, whiteSpace: 'nowrap', opacity: open ? 1 : 0.92 }}
      aria-expanded={open}
      onClick={onClick}
      title="Show, hide and order columns, and choose the font size. Click a header to sort; drag the line between two headers to change the width."
    >
      ⚙ COLUMNS{byDefault ? ' · DEFAULT' : ''}
      {hidden ? ` (${labels - hidden}/${labels})` : ''}
    </button>
  )
}

const hiddenIn = (pref?: { hidden?: string[] }) => pref?.hidden?.length || 0

export default function TableKit({ isSuperAdmin = false }: { isSuperAdmin?: boolean }) {
  const path = usePathname() || ''
  const layouts = useLayouts()
  const { own, defaults, prefs, prefsRef, update } = layouts
  const prefOf = useCallback((h: string) => prefsRef.current[h], [prefsRef])
  const metas = useTables(path, { prefOf, update })
  usePhoneCards(path)
  useSorting(metas, prefs)
  const { active, open, setOpen } = useTableUnderPointer(path)
  const css = useMemo(() => layoutCss(metas, prefs), [metas, prefs])
  const meta = active ? metas.find(m => m.h === active.h) : undefined

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: css }} />
      {active && meta && (
        <div
          data-tk-ui=""
          style={{
            position: 'fixed',
            top: Math.max(active.top - 24, 2),
            insetInlineEnd: Math.max(active.end, 2),
            zIndex: 60,
          }}
        >
          <ColumnsButton
            labels={meta.labels.length}
            hidden={hiddenIn(prefs[meta.h])}
            byDefault={!own[meta.h] && !!defaults[meta.h]}
            open={open}
            onClick={() => setOpen(o => !o)}
          />
          {open && (
            <ColumnChooser meta={meta} layouts={layouts} isSuperAdmin={isSuperAdmin} onDone={() => setOpen(false)} />
          )}
        </div>
      )}
    </>
  )
}
