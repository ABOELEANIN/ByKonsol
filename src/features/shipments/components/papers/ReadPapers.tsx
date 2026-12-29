'use client'
import { useRef } from 'react'
import { Btn, C, exo } from '@/shared/ui/kit'
import { Hint } from '@/shared/ui/register'
import type { ReadPapers as Reading } from '../../hooks/useReadPapers'
import type { Picked } from '../../lib/goods'
import { wide } from '../detail/fields'
import { InvoiceCheck } from './InvoiceCheck'
import { PackingBoxes } from './PackingBoxes'

const FILES = '.pdf,.xlsx,.xlsm,.csv,.docx,.txt,.png,.jpg,.jpeg,.webp'
const PAPERS = {
  INVOICE: {
    label: 'INVOICE (OPTIONAL)',
    upload: 'UPLOAD THE INVOICE',
    hint: {
      PO: 'The app compares its quantities with the ones you entered and with the purchase order.',
      SO: 'The app compares its quantities with the ones you entered and with the sales order.',
    },
  },
  PACKING_LIST: {
    label: 'PACKING LIST (OPTIONAL)',
    upload: 'UPLOAD THE PACKING LIST',
    hint: {
      PO: 'The app takes the weight and the CBM from it for the Logistics team.',
      SO: 'The app takes the weight and the CBM from it for the Logistics team.',
    },
  },
}
type Kind = keyof typeof PAPERS

function Upload({ paper, file, papers }: { paper: Kind; file?: string; papers: Reading }) {
  const box = useRef<HTMLInputElement>(null)
  const { label, upload, hint } = PAPERS[paper]
  const { busy, why, take, kind } = papers
  return (
    <div style={{ display: 'grid', gap: 6, justifyItems: 'start' }}>
      <span style={{ fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>{label}</span>
      <Btn variant="ghost" disabled={!!busy} onClick={() => box.current?.click()}>
        {busy === paper ? 'READING THE FILE…' : upload}
      </Btn>
      <input
        ref={box}
        type="file"
        hidden
        aria-label={upload}
        accept={FILES}
        onChange={e => {
          const chosen = e.target.files?.[0]
          if (chosen) take(paper, chosen)
          // the same file can be chosen again
          e.target.value = ''
        }}
      />
      {file && (
        <span translate="no" style={{ color: C.text, overflowWrap: 'anywhere' }}>
          {file}
        </span>
      )}
      <Hint>{hint[kind]}</Hint>
      {why?.paper === paper && (
        <div role="alert" style={{ color: C.red }}>
          {why.text}
        </div>
      )}
    </div>
  )
}

type Props = { papers: Reading; goods: Picked[]; setGoods: (goods: Picked[]) => void }
/** The invoice and the packing list of the vendor, or for the customer: read by the app, compared, and not kept (docs/adr/0063) */
export function ReadPapers({ papers, goods, setGoods }: Props) {
  const { open, invoice, packing, cargo } = papers
  if (!open) return null
  return (
    <section
      aria-label="INVOICE AND PACKING LIST"
      style={{ display: 'grid', gap: 14, fontFamily: exo, fontSize: 13, color: C.sec, minWidth: 0 }}
    >
      <div style={{ ...wide(300), marginBottom: 0 }}>
        <Upload paper="INVOICE" file={invoice?.file} papers={papers} />
        <Upload paper="PACKING_LIST" file={packing?.file} papers={papers} />
      </div>
      <Hint>The files are only read by AI. The app does not save them.</Hint>
      {invoice && <InvoiceCheck rows={invoice.rows} goods={goods} setGoods={setGoods} />}
      {packing && cargo && <PackingBoxes cargo={cargo} differs={packing.differs} set={papers.setSize} />}
    </section>
  )
}
