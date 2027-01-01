'use client'
import { Fragment, useState } from 'react'
import { unitPrice } from '@/shared/lib/unitPrice'
import { Btn, C, exo, mono, Td, Th } from '@/shared/ui/kit'
import { dt, money, preferences, type Agreement } from '../../lib/customs'
import type { Dec, Line } from '../../lib/customs'
import {
  addInvoiceLines,
  addLine,
  agreed,
  invoiceSide,
  isExport,
  removeLine,
  taxOf,
  withLine,
} from '../../lib/declaration'
import type { Customs } from '../../hooks/useCustoms'
import { hsCell, numTd, selStyle, textCell } from '../customsCells'
import { useSources } from '../../hooks/useSources'
import { sourced } from '../../lib/sources'
import { Chain } from './Chain'
import { ContainersOf } from './ContainersOf'
import { LineClearance } from './LineClearance'
import { LinkedInvoiceLines } from './LinkedInvoiceLines'
import { SourceGrid } from './SourceGrid'
import { Sign } from '@/shared/ui/Sign'

const SOURCED = { NONE: ['CHOOSE', C.amber], ALL: ['CHOSEN', C.green], DIFFERS: ['DIFFERS', C.red] } as const

const Unconfirmed = ({ on }: { on: boolean }) =>
  on && <div style={{ fontSize: 11, color: C.amber }}>Treatment not confirmed</div>

type PreferenceProps = { at: string; agreements: Agreement[]; set: (preference: string) => void }
/** The agreement under which a line asks for less duty */
const Preference = ({ at, agreements, set }: PreferenceProps) => (
  <select aria-label="PREFERENCE" value={at} onChange={e => set(e.target.value)} style={selStyle}>
    {preferences(agreements, at).map(p => (
      <option key={p.value} value={p.value}>
        {p.label}
      </option>
    ))}
  </select>
)

/** What an import is asked for in the currency of customs. An export has no such estimate */
const Due = ({ l, type, currency }: { l: Line; type: string; currency?: string }) => {
  const due = taxOf(l, type)
  return <Td style={numTd}>{due != null && `${currency || ''} ${money(due)}`}</Td>
}

const priceOf = (l: Line) =>
  unitPrice(l.customs_value, l.quantity)?.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })

const HEADS = ['#', 'HS CODE', 'SOURCE', 'DESCRIPTION', 'ORIGIN', 'QTY', 'UNIT', 'UNIT PRICE', 'CUSTOMS VALUE']
const headsOf = (isEcd: boolean) => [...HEADS, 'PREFERENCE', 'INVOICE LINES', ...(isEcd ? [] : ['DUTY', 'VAT']), '']

/** How duty and VAT are worked out, or why there are none */
const Taxes = ({ dec }: { dec: Dec }) => (
  <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, marginTop: 12, lineHeight: 1.6 }}>
    {isExport(dec) ? (
      <div>
        Exported goods pay no import duty and their VAT rate is zero. Some goods have an export duty; the app does not
        work it out.
      </div>
    ) : (
      <div>
        Duty and VAT are estimates: duty comes from the organization's own rate for the HS code, then the country
        tariff; an agreement counts as zero duty only where that is confirmed; VAT is 14% of value plus duty.
      </div>
    )}
    {!isExport(dec) && dec.tax_currency && dec.currency !== dec.tax_currency && !dec.fx_rate && (
      <div style={{ color: C.amber }}>Enter the exchange rate to see duty and VAT in the currency of customs.</div>
    )}
  </div>
)

function LineRow({
  l,
  i,
  isEcd,
  currency,
  agreements,
  findHs,
  set,
  onOpen,
  onRemove,
}: {
  l: Line
  i: number
  isEcd: boolean
  currency?: string
  agreements: Agreement[]
  findHs: (text: string) => void
  set: (part: Partial<Line>) => void
  onOpen: () => void
  onRemove: () => void
}) {
  const links = (l.invoice_links || []).length
  const from = sourced(l)
  return (
    <tr>
      <Td style={{ fontFamily: mono, fontSize: 12 }}>{i + 1}</Td>
      <Td>{hsCell(findHs, l.hs_code, v => set({ hs_code: v }), l.hs_desc || '', 'HS CODE')}</Td>
      <Td>
        <Btn small variant="ghost" color={SOURCED[from][1]} onClick={() => onOpen()}>
          {SOURCED[from][0]}
        </Btn>
        <div translate="no" style={{ fontFamily: mono, fontSize: 11, color: C.sec }}>
          {l.item_code}
        </div>
        <Unconfirmed on={!isEcd && !l.treatment} />
      </Td>
      <Td>{textCell(l.description, v => set({ description: v }), 170, '', exo, 'DESCRIPTION')}</Td>
      <Td>
        {textCell(l.origin_country, v => set({ origin_country: v.toUpperCase().slice(0, 2) }), 46, 'CN', exo, 'ORIGIN')}
      </Td>
      <Td>{textCell(l.quantity, v => set({ quantity: v }), 70, '', exo, 'QTY')}</Td>
      <Td>{textCell(l.uom, v => set({ uom: v.toUpperCase() }), 56, 'KGM', exo, 'UNIT')}</Td>
      <Td style={numTd}>{priceOf(l)}</Td>
      <Td>{textCell(l.customs_value, v => set({ customs_value: v }), 100, '', exo, 'CUSTOMS VALUE')}</Td>
      <Td>
        <Preference at={l.preference || 'NONE'} agreements={agreements} set={preference => set({ preference })} />
      </Td>
      <Td>
        <Btn small variant="ghost" color={links ? C.green : C.blue} onClick={() => onOpen()}>
          {links > 0 && <Sign name="hyperlink" />} {links > 0 ? links : '+ LINK'}
        </Btn>
      </Td>
      {!isEcd && <Due l={l} type="DUTY" currency={currency} />}
      {!isEcd && <Due l={l} type="VAT" currency={currency} />}
      <Td>
        <Btn small variant="ghost" color={C.red} onClick={onRemove} title="REMOVE">
          ✕
        </Btn>
      </Td>
    </tr>
  )
}

/** The lines of a declaration, by hand or from an invoice, with the invoice lines they link to */
export function DeclarationLines({ m, dec, change }: { m: Customs; dec: Dec; change: (to: (d: Dec) => Dec) => void }) {
  const [open, setOpen] = useState<number | null>(null)
  const isEcd = isExport(dec)
  const sources = useSources(m.supabase, dec)
  const pick = (m.home?.invoice_lines || []).filter(v => v.direction === invoiceSide(dec))
  const invoices = (m.home?.invoices || [])
    .filter(i => i.direction === invoiceSide(dec))
    .map(i => ({
      value: i.id,
      label: `${i.invoice_no} · ${dt(i.invoice_date)} · ${i.currency || ''} ${money(i.value)}`,
    }))
  function addFrom(id: string) {
    if (!id) return
    const rows = pick.filter(v => v.invoice_id === id)
    if (!rows.length) {
      m.flash('This invoice has no lines', false)
      return
    }
    const add = agreed(rows, q => window.confirm(q))
    if (!add.length) return
    setOpen(null)
    change(d => addInvoiceLines(d, add))
  }
  return (
    <>
      <ContainersOf all={sources.containers} dec={dec} change={change} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '16px 0 8px' }}>
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, flex: 1 }}>LINES</span>
        <select aria-label="INVOICE LINES" value="" onChange={e => addFrom(e.target.value)} style={selStyle}>
          <option value="">{isEcd ? 'Add lines from a sales invoice…' : 'Add lines from a purchase invoice…'}</option>
          {invoices.map(o => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div style={{ overflowX: 'auto', flexShrink: 0 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {headsOf(isEcd).map(h => (
                <Th key={h}>{h}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {dec.lines.map((l, i) => (
              <Fragment key={i}>
                <LineRow
                  l={l}
                  i={i}
                  isEcd={isEcd}
                  currency={dec.tax_currency}
                  agreements={m.home?.agreements || []}
                  findHs={m.hs.find}
                  set={part => change(d => withLine(d, i, part))}
                  onOpen={() => setOpen(open === i ? null : i)}
                  onRemove={() => {
                    setOpen(null)
                    change(d => removeLine(d, i))
                  }}
                />
                {open === i && (
                  <tr>
                    <td
                      colSpan={headsOf(isEcd).length}
                      style={{
                        paddingBlock: '6px 12px',
                        paddingInline: '34px 10px',
                        background: C.bg,
                        borderBottom: `1px solid ${C.border}`,
                      }}
                    >
                      {!isEcd && <LineClearance line={l} set={part => change(d => withLine(d, i, part))} />}
                      <SourceGrid line={l} i={i} s={sources} change={change} />
                      {l.id && <Chain key={l.id} m={m} line={l.id} />}
                      <LinkedInvoiceLines line={l} i={i} isEcd={isEcd} pick={pick} change={change} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: 10 }}>
        <Btn small variant="ghost" color={C.blue} onClick={() => change(addLine)}>
          + ADD LINE
        </Btn>
      </div>
      <Taxes dec={dec} />
    </>
  )
}
