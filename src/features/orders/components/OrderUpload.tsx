'use client'
import type { OrdersM } from './useOrders'
import { Btn, C, Drawer } from '@/shared/ui/kit'
import { isReady } from '../lib/importRules'
import ImportMapper from './ImportMapper'
import { PreviewNotes } from './upload/PreviewNotes'
import { PreviewOptions } from './upload/PreviewOptions'
import { PreviewTable } from './upload/PreviewTable'

function Foot({ m, ready }: { m: OrdersM; ready: number }) {
  const { kind, busy, reading, setPreview, importPreview } = m
  return (
    <>
      <Btn variant="ghost" color={C.muted} onClick={() => setPreview(null)}>
        CLOSE
      </Btn>
      <Btn disabled={busy || !ready} onClick={importPreview}>
        {busy ? reading || 'IMPORTING…' : `IMPORT ${ready.toLocaleString()} ${kind === 'PO' ? 'POS' : 'SOS'}`}
      </Btn>
    </>
  )
}

/** The windows of an upload: matching the columns of a report, and checking the orders before they are saved */
export default function OrderUpload({ m }: { m: OrdersM }) {
  const { kind, uoms, flash, node, company } = m
  const { preview, setPreview, mapper, setMapper, mapperDone, mapperAi } = m
  const ready = preview?.orders.filter(isReady).length || 0
  return (
    <>
      <Drawer
        open={!!preview}
        onClose={() => setPreview(null)}
        kicker="UPLOAD"
        title={(preview?.file || '').toUpperCase()}
        footer={<Foot m={m} ready={ready} />}
      >
        {preview && (
          <>
            <PreviewNotes preview={preview} />
            {preview.orders.length > 0 && <PreviewOptions m={m} preview={preview} />}
            <PreviewTable m={m} preview={preview} />
          </>
        )}
      </Drawer>
      {mapper && (
        <ImportMapper
          open
          rows={mapper.rows}
          fileName={mapper.fileName}
          note={mapper.note}
          kind={kind}
          company={company}
          uomCodes={uoms.map(u => u.code)}
          onClose={() => setMapper(null)}
          onApply={mapperDone}
          onAi={mapper.rows.length <= 600 ? mapperAi : undefined}
          flash={flash}
        />
      )}
      {node}
    </>
  )
}
