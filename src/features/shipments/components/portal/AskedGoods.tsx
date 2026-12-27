import { ListCard } from '@/shared/ui/PageParts'
import { qty } from '../../lib/goods'
import { font } from '../detail/look'

export type Asked = {
  id: string
  order_no: string
  line_no: number
  item_code: string | null
  description: string | null
  uom: string
  qty: number
}
const cell: React.CSSProperties = {
  ...{ padding: '12px 16px', fontFamily: font, fontSize: 13, color: 'var(--byk-text)' },
  borderTop: '1px solid var(--byk-border)',
}

/** The goods of a shipping request that my organization created itself, without prices */
export function AskedGoods({ goods }: { goods: Asked[] }) {
  if (!goods.length) return null
  return (
    <section aria-label="GOODS YOU ASKED TO SHIP" style={{ marginBottom: 20 }}>
      <div style={{ fontFamily: font, fontWeight: 700, fontSize: 14, color: 'var(--byk-text)', marginBottom: 12 }}>
        GOODS YOU ASKED TO SHIP
      </div>
      <ListCard head={['ORDER', 'GOODS', 'QUANTITY']} none="Nothing found." empty={false}>
        {goods.map(g => (
          <tr key={g.id}>
            <td translate="no" style={cell}>{`${g.order_no} / ${g.line_no}`}</td>
            <td translate="no" style={cell}>
              {[g.item_code, g.description].filter(Boolean).join(' · ')}
            </td>
            <td translate="no" style={cell}>{`${qty(g.qty)} ${g.uom}`}</td>
          </tr>
        ))}
      </ListCard>
    </section>
  )
}
