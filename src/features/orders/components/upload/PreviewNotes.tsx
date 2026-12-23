'use client'
import type { ReactNode } from 'react'
import { C, exo } from '@/shared/ui/kit'
import type { Preview } from '../../lib/importRules'

function Box({ color, children }: { color: string; children: ReactNode }) {
  return (
    <div
      style={{
        border: `1px solid ${color}55`,
        borderRadius: 8,
        padding: '8px 12px',
        fontFamily: exo,
        fontSize: 13,
        color,
      }}
    >
      {children}
    </div>
  )
}

/** What the reading of the file has to say: problems, notes, counts, and orders that were not imported */
export function PreviewNotes({ preview }: { preview: Preview }) {
  return (
    <>
      {preview.problems.map(p => (
        <div key={p} style={{ color: C.red, fontFamily: exo, fontSize: 13 }}>
          ✗ {p}
        </div>
      ))}
      {preview.ai && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.5 }}>
          AI organised this file into {preview.orders.length} {preview.orders.length === 1 ? 'order' : 'orders'}. Check
          it before importing: fix the header values here if needed. An external organization without a tax ID gets a
          temporary ID (TMP-…) that you verify later.
        </div>
      )}
      {preview.notes.length > 0 && (
        <Box color={C.amber}>
          {preview.notes.map(n => (
            <div key={n}>• {n}</div>
          ))}
        </Box>
      )}
      {preview.stats && (
        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontFamily: exo, fontSize: 13, color: C.sec }}>
          <span>
            <b style={{ color: C.text }}>{preview.stats.rows.toLocaleString()}</b> rows read
          </span>
          <span>
            <b style={{ color: C.text }}>{preview.orders.length.toLocaleString()}</b> orders,{' '}
            <b style={{ color: C.text }}>{preview.stats.lines.toLocaleString()}</b> items
          </span>
          {preview.stats.noOrder > 0 && (
            <span>{preview.stats.noOrder.toLocaleString()} rows without an order number left out</span>
          )}
          {preview.stats.noItem > 0 && (
            <span>{preview.stats.noItem.toLocaleString()} lines without a goods/service code skipped</span>
          )}
          {preview.stats.duplicates > 0 && (
            <span>{preview.stats.duplicates.toLocaleString()} repeated rows counted once</span>
          )}
        </div>
      )}
      {preview.failures && preview.failures.length > 0 && (
        <Box color={C.red}>
          <div style={{ marginBottom: 4 }}>
            {`${preview.failures.length} ${preview.failures.length === 1 ? 'order was' : 'orders were'} not imported:`}
          </div>
          {preview.failures.slice(0, 15).map((x, i) => (
            <div key={i}>• {x}</div>
          ))}
          {preview.failures.length > 15 && <div>{`…and ${preview.failures.length - 15} more`}</div>}
        </Box>
      )}
    </>
  )
}
