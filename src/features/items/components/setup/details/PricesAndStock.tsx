'use client'
import { C, exo, mono, Td, Th } from '@/shared/ui/kit'
import { fmt, lab, Section, type Any } from '../shared'

/** The sales prices, which are changed on their own tab. */
export function PriceList({ prices }: { prices: Any[] }) {
  return (
    <Section title="SALES PRICES" sub="EDIT ON THE SALES PRICES TAB">
      {prices.length === 0 ? (
        <div style={lab}>NO PRICES</div>
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>LIST</Th>
              <Th>CUSTOMER</Th>
              <Th>FROM QTY</Th>
              <Th>PRICE</Th>
              <Th>FROM</Th>
              <Th>TO</Th>
            </tr>
          </thead>
          <tbody>
            {prices.map(x => (
              <tr key={x.id}>
                <Td style={{ fontFamily: mono }}>{x.list}</Td>
                <Td style={{ fontFamily: exo }}>{x.partner_uid ? x.partner_name : 'All customers'}</Td>
                <Td style={{ fontFamily: mono }}>{fmt(x.min_qty)}</Td>
                <Td style={{ fontFamily: mono, color: C.text }}>
                  {fmt(x.price)} {x.currency}
                  {Number(x.per_qty) !== 1 ? ` / ${fmt(x.per_qty)}` : ''}
                </Td>
                <Td style={{ fontFamily: mono }}>{x.from}</Td>
                <Td style={{ fontFamily: mono }}>{x.to || '—'}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}

/** What is on hand at each site. */
export function StockList({ stock, unit }: { stock: Any[]; unit: string }) {
  return (
    <Section title="STOCK ON HAND" sub={unit}>
      {stock.length === 0 ? (
        <div style={lab}>NO STOCK</div>
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>SITE</Th>
              <Th>BIN</Th>
              <Th>LOT</Th>
              <Th>ON HAND</Th>
              <Th>LAST MOVE</Th>
            </tr>
          </thead>
          <tbody>
            {stock.map((x, k) => (
              <tr key={k}>
                <Td style={{ fontFamily: mono }}>{x.site_code}</Td>
                <Td style={{ fontFamily: mono }}>{x.bin_code || '—'}</Td>
                <Td style={{ fontFamily: mono }}>{x.lot_no || '—'}</Td>
                <Td style={{ fontFamily: mono, color: C.text }}>{fmt(x.qty_on_hand)}</Td>
                <Td style={{ fontFamily: mono }}>
                  {x.last_move_at ? new Date(x.last_move_at).toLocaleDateString() : ''}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}
