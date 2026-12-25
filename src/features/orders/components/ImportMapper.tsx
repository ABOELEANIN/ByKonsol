'use client'
import { useEffect, useRef, useState } from 'react'
import { Btn, C, Drawer, exo } from '@/shared/ui/kit'
import { useImportMapping } from '../hooks/useImportMapping'
import type { OrderKind } from '../lib/ordersExcel'
import { applyMapping, type ApplyResult } from '../lib/ordersMapping'
import { FieldTable } from './mapper/FieldTable'
import { MapperOptions } from './mapper/MapperOptions'
import { UomGrid } from './mapper/UomGrid'

function StillNeeded({ m }: { m: ReturnType<typeof useImportMapping> }) {
  const { missing, unmappedUom } = m
  if (!missing.length && !unmappedUom.length) return null
  return (
    <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>
      {missing.length > 0 && <div>Still needed: {missing.join(', ')}.</div>}
      {unmappedUom.length > 0 && <div>Pick a portal UOM for: {unmappedUom.map(u => u.value).join(', ')}.</div>}
    </div>
  )
}

/** Map a report's columns to order fields once; the mapping is saved for the company and reused for the same layout. */
export default function ImportMapper({
  open,
  rows,
  fileName,
  note,
  kind,
  company,
  uomCodes,
  onClose,
  onApply,
  onAi,
  flash,
}: {
  open: boolean
  rows: string[][]
  fileName: string
  note?: string
  kind: OrderKind
  company: string
  uomCodes: string[]
  onClose: () => void
  onApply: (r: ApplyResult) => void
  onAi?: () => void
  flash: (m: string, ok?: boolean) => void
}) {
  const m = useImportMapping({ open, rows, fileName, kind, company, uomCodes, flash })
  const { map, body, missing, unmappedUom, uomValues } = m
  const [busy, setBusy] = useState(false)
  const shown = useRef(true)
  useEffect(() => {
    shown.current = true
    return () => {
      shown.current = false
    }
  }, [])

  async function apply() {
    setBusy(true)
    await m.save()
    // Let the button repaint before the heavy work
    setTimeout(() => {
      if (!shown.current) return // closed meanwhile
      try {
        onApply(applyMapping(rows, map))
      } finally {
        setBusy(false)
      }
    }, 30)
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      kicker="MATCH THE COLUMNS"
      title={fileName.toUpperCase()}
      footer={
        <>
          {onAi && (
            <Btn variant="ghost" color={C.purple} onClick={onAi} title="Small files only">
              LET AI READ IT INSTEAD
            </Btn>
          )}
          <span style={{ marginInlineEnd: 'auto' }} />
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn disabled={busy || missing.length > 0 || unmappedUom.length > 0} onClick={apply}>
            {busy ? 'CHECKING…' : `CHECK ${body.length.toLocaleString()} ROWS`}
          </Btn>
        </>
      }
    >
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.5 }}>
        {rows.length.toLocaleString()} rows × {m.ncols} columns. Pick the column for each field once; the mapping is
        saved for this organization and filled in automatically next time a file with the same layout is uploaded.
        Nothing is saved to orders until you import on the next screen.
      </div>
      {note && (
        <div
          style={{
            border: `1px solid ${C.amber}55`,
            borderRadius: 8,
            padding: '8px 12px',
            fontFamily: exo,
            fontSize: 13,
            color: C.amber,
          }}
        >
          {note}
        </div>
      )}

      <MapperOptions m={m} />
      <FieldTable m={m} />
      {uomValues.length > 0 && <UomGrid m={m} uomCodes={uomCodes} />}
      <StillNeeded m={m} />
    </Drawer>
  )
}
