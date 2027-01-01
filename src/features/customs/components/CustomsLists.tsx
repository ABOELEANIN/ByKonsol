'use client'
import { Badge, C, Empty, mono, Td, Th } from '@/shared/ui/kit'
import { PROCEDURES, SCENARIOS, wordOf } from '../lib/clearance'
import { CH_COLOR, dt, money, REGIMES } from '../lib/customs'
import type { Home, Missing, Opt } from '../lib/customs'
import { numTd } from './customsCells'
import { pressRow } from '@/shared/ui/press'

const TypeBadge = ({ d }: { d: Home['declarations'][number] }) => (
  <Badge color={d.decl_type === 'ECD' ? C.blue : C.orange}>
    {d.decl_type || (d.direction === 'EXPORT' ? 'ECD' : 'ICD')}
  </Badge>
)

const lacks = (d: Home['declarations'][number], place: Missing) => !!d.missing?.includes(place)

function PlaceCell({ code, name, lacks }: { code: string | null; name: string | null; lacks: boolean }) {
  return (
    <Td>
      {lacks && <Badge color={C.orange}>MISSING</Badge>}
      {code && (
        <span title={name || ''} style={{ fontFamily: mono, fontSize: 12 }}>
          {code}
        </span>
      )}
    </Td>
  )
}

export function DeclarationList({ rows, onOpen }: { rows: Home['declarations']; onOpen: (id: string) => void }) {
  if (!rows.length) return <Empty>NO DECLARATIONS YET</Empty>
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {[
              'TYPE',
              'DECLARATION NO',
              'ACID / UCRD',
              'SHIPMENT',
              'POF · FILING',
              'POL · LOADING',
              'POD · DISCHARGE',
              'REGIME',
              'PROCEDURE',
              'CHANNEL',
              'STATUS',
              'CUSTOMS VALUE',
              'DUTY',
              'TAXES TOTAL',
            ].map(h => (
              <Th key={h}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(d => (
            <tr key={d.id} {...pressRow(() => onOpen(d.id))} style={{ cursor: 'pointer' }}>
              <Td>
                <TypeBadge d={d} />
              </Td>
              <Td style={{ fontFamily: mono, fontSize: 12 }}>{d.declaration_no || '—'}</Td>
              <Td style={{ fontFamily: mono, fontSize: 12 }}>{(d.decl_type === 'ECD' ? d.ucr_no : d.acid_no) || ''}</Td>
              <Td>{d.shipment_ref || ''}</Td>
              <PlaceCell code={d.customs_office} name={d.filing_name} lacks={lacks(d, 'POF')} />
              <PlaceCell code={d.loading_place} name={d.loading_name} lacks={lacks(d, 'POL')} />
              <PlaceCell code={d.discharge_place} name={d.discharge_name} lacks={lacks(d, 'POD')} />
              <Td>{wordOf(REGIMES, d.regime) || d.regime}</Td>
              <Td>
                {wordOf(PROCEDURES, d.procedure)}
                {d.scenario && <div style={{ fontSize: 12 }}>{wordOf(SCENARIOS, d.scenario)}</div>}
              </Td>
              <Td>{d.channel && <Badge color={CH_COLOR[d.channel]}>{d.channel}</Badge>}</Td>
              <Td>{d.status}</Td>
              <Td style={numTd}>
                {d.currency} {money(d.customs_value)}
              </Td>
              <Td style={numTd}>{d.duty != null && `${d.tax_currency} ${money(d.duty)}`}</Td>
              <Td style={numTd}>{d.taxes_total != null && `${d.tax_currency} ${money(d.taxes_total)}`}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function InvoiceList({
  rows,
  shipOpts,
  onOpen,
}: {
  rows: Home['invoices']
  shipOpts: Opt[]
  onOpen: (id: string) => void
}) {
  if (!rows.length) return <Empty>NO COMMERCIAL INVOICES YET</Empty>
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {['INVOICE NO', 'TYPE', 'SELLER / BUYER', 'DATE', 'SHIPMENT', 'LINES', 'VALUE'].map(h => (
              <Th key={h}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(i => (
            <tr key={i.id} {...pressRow(() => onOpen(i.id))} style={{ cursor: 'pointer' }}>
              <Td style={{ fontFamily: mono, fontSize: 12 }}>{i.invoice_no}</Td>
              <Td>
                <Badge color={i.direction === 'SALE' ? C.blue : C.orange}>
                  {i.direction === 'SALE' ? 'SALES INVOICE' : 'PURCHASE INVOICE'}
                </Badge>
              </Td>
              <Td>{i.other_name || ''}</Td>
              <Td>{dt(i.invoice_date)}</Td>
              <Td>{shipOpts.find(s => s.value === i.shipment_id)?.label || ''}</Td>
              <Td style={numTd}>{i.lines}</Td>
              <Td style={numTd}>
                {i.currency || ''} {money(i.value)}
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
