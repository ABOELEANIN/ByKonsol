import { Fields } from '@/features/customs/fields'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, Table, Value } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useIda'
import { editProduct, lineFields, productFields, typed } from '../lib/forms'
import { FormWindow, Rows } from './parts'

function ProductionLines({ m }: { m: Loaded }) {
  return (
    <Card
      title="PRODUCTION LINES"
      right={
        <Btn small onClick={() => m.line.open({})}>
          + NEW LINE
        </Btn>
      }
    >
      {!m.home.lines.length ? (
        <Empty>No production lines yet.</Empty>
      ) : (
        <Table heads={['NUMBER', 'NAME', 'FACTORY', 'ENDED ON', '']}>
          {m.home.lines.map(l => (
            <tr key={l.id}>
              <Td>
                <Value>{l.line_no}</Value>
              </Td>
              <Td style={{ color: C.text }}>
                <Value>{l.name}</Value>
              </Td>
              <Td>
                <Value>{l.site_code || ''}</Value>
              </Td>
              <Td>
                <Value>{l.ended_on || ''}</Value>
              </Td>
              <Td>
                <Btn
                  small
                  variant="ghost"
                  onClick={() => m.line.open(typed(l, ['id', 'line_no', 'name', 'site_code', 'ended_on']))}
                >
                  CHANGE
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function Products({ m }: { m: Loaded }) {
  const licence = (id: string | null) => m.home.licences.find(l => l.id === id)?.licence_no ?? ''
  return (
    <>
      <Card
        title="REGISTERED PRODUCTS"
        right={
          <Btn small onClick={() => m.product.open({ head: {}, goods: [] })}>
            + NEW PRODUCT
          </Btn>
        }
      >
        <div style={{ padding: '10px 14px' }}>
          <Hint>
            A product as the authority registered it, and the goods and pack sizes that you sell as this product.
          </Hint>
        </div>
        {!m.home.products.length ? (
          <Empty>No registered products yet.</Empty>
        ) : (
          <Table
            list="industrial-products"
            heads={['NUMBER', 'PRODUCT', 'REGISTER OR LICENCE', 'FACTORY', 'SOLD AS', '']}
          >
            {m.home.products.map(p => (
              <tr key={p.id} style={{ opacity: p.ended_on ? 0.6 : 1 }}>
                <Td>
                  <Value>{p.product_no}</Value>
                </Td>
                <Td style={{ color: C.text }}>
                  <Value>{[p.name, p.model].filter(Boolean).join(' · ')}</Value>
                </Td>
                <Td>
                  <Value>{licence(p.licence_id)}</Value>
                </Td>
                <Td>
                  <Value>{p.site_code || ''}</Value>
                </Td>
                <Td>
                  {p.goods.map(g => (
                    <div key={g.item_code}>
                      <Value>
                        {g.item_code} = {g.units} {p.uom}
                      </Value>
                    </div>
                  ))}
                </Td>
                <Td>
                  <Btn
                    small
                    variant="ghost"
                    onClick={() =>
                      m.product.open({
                        head: editProduct(p),
                        goods: p.goods.map(g => typed(g, ['item_code', 'units'])),
                      })
                    }
                  >
                    CHANGE
                  </Btn>
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <div style={{ height: 14 }} />
      <ProductionLines m={m} />
    </>
  )
}

export function ProductForms({ m }: { m: Loaded }) {
  const [p, l] = [m.product.row, m.line.row]
  const registers = m.home.licences
    .filter(x => ['INDUSTRIAL_REGISTER', 'OPERATING_LICENCE'].includes(x.kind) && x.status !== 'WITHDRAWN')
    .map(x => ({ value: x.id, label: `${x.licence_no} · v${x.version}` }))
  return (
    <>
      {p && (
        <FormWindow title="REGISTERED PRODUCT" busy={m.busy} close={m.product.close} save={() => m.saveProduct(p)}>
          <Fields
            specs={productFields(m.sites, registers)}
            values={p.head}
            set={part => m.product.change(x => ({ ...x, head: { ...x.head, ...part } }))}
          />
          <Rows
            title="GOODS SOLD AS THIS PRODUCT"
            add="+ ADD GOODS"
            rows={p.goods}
            specs={[
              { key: 'item_code', label: 'GOODS', kind: 'goods', required: true },
              { key: 'units', label: 'UNITS OF THE PRODUCT IN ONE', kind: 'number', required: true },
            ]}
            fresh={() => ({ units: '1' })}
            set={goods => m.product.change(x => ({ ...x, goods }))}
          />
        </FormWindow>
      )}
      {l && (
        <FormWindow title="PRODUCTION LINE" busy={m.busy} close={m.line.close} save={() => m.saveLine(l)}>
          <Fields specs={lineFields(m.sites)} values={l} set={part => m.line.change(x => ({ ...x, ...part }))} />
        </FormWindow>
      )}
    </>
  )
}
