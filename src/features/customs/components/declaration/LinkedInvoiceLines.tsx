'use client'
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import { qty } from '../../lib/customs'
import type { Dec, Line, PickLine } from '../../lib/customs'
import { agreed, linkable, linkLine, unlink, withLink } from '../../lib/declaration'
import { selStyle, textCell } from '../customsCells'

/** The invoice lines that one line of a declaration links to */
export function LinkedInvoiceLines({
  line,
  i,
  isEcd,
  pick,
  change,
}: {
  line: Line
  i: number
  isEcd: boolean
  pick: PickLine[]
  change: (to: (d: Dec) => Dec) => void
}) {
  const links = line.invoice_links || []
  return (
    <>
      <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginBottom: 6 }}>
        {isEcd ? 'LINKED SALES INVOICE LINES' : 'LINKED PURCHASE INVOICE LINES'}
      </div>
      {links.length === 0 && (
        <div style={{ fontFamily: exo, fontSize: 12, color: C.muted, marginBottom: 6 }}>
          No invoice lines linked yet.
        </div>
      )}
      {links.map((k, x) => (
        <div
          key={k.invoice_line_id}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 4,
            fontFamily: exo,
            fontSize: 12,
            color: C.text,
          }}
        >
          <span style={{ fontFamily: mono, minWidth: 150 }}>
            {k.invoice_no} / {k.line_no}
          </span>
          <span style={{ flex: 1, color: C.muted }}>{k.description || ''}</span>
          <span style={{ color: C.faint }}>QTY</span>
          {textCell(k.quantity, v => change(d => withLink(d, i, x, { quantity: v })), 70, '', mono, 'QTY')}
          <span style={{ color: C.faint }}>VALUE</span>
          {textCell(k.value, v => change(d => withLink(d, i, x, { value: v })), 90, '', mono, 'VALUE')}
          <Btn small variant="ghost" color={C.red} onClick={() => change(d => unlink(d, i, x))}>
            ✕
          </Btn>
        </div>
      ))}
      <select
        aria-label="INVOICE LINES"
        value=""
        onChange={e => {
          const v = pick.find(p => p.id === e.target.value)
          if (v && agreed([v], q => window.confirm(q)).length) change(d => linkLine(d, i, v))
        }}
        style={{ ...selStyle, marginTop: 4, maxWidth: 640 }}
      >
        <option value="">
          {pick.length
            ? '+ Link an invoice line…'
            : isEcd
              ? 'No sales invoices yet: add one in COMMERCIAL INVOICES'
              : 'No purchase invoices yet: add one in COMMERCIAL INVOICES'}
        </option>
        {linkable(line, pick).map(v => (
          <option
            key={v.id}
            value={v.id}
          >{`${v.invoice_no} / ${v.line_no} · ${v.hs_code || ''} · ${v.description || v.item_code || ''} · ${qty(v.quantity)} ${v.uom || ''} (${qty(v.declared_qty)} declared)`}</option>
        ))}
      </select>
    </>
  )
}
