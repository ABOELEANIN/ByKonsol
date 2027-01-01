import { PickGoods } from '@/features/customs/goods'
import { Btn, C, Empty, Field, Input, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, Table, Typed, Value } from '@/shared/ui/register'
import type { QizPage } from '../hooks/useQiz'
import { productForm, type Home, type ProductForm } from '../lib/qiz'
import { FormWindow } from './parts'

/** The products that may go to the United States under the zones, and why */
export function Products({ m, home }: { m: QizPage; home: Home }) {
  return (
    <Card
      title="ELIGIBLE PRODUCTS"
      right={
        <Btn small disabled={!home.on} onClick={() => m.product.open(productForm())}>
          + NEW PRODUCT
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>Any goods can be eligible. Write down why, for example the letter that says so.</Hint>
      </div>
      {home.products.length === 0 ? (
        <Empty>No eligible products yet.</Empty>
      ) : (
        <Table list="eligible-products" heads={['PRODUCT', 'WHY', 'VALID', '']}>
          {home.products.map(p => (
            <tr key={p.id}>
              <Td style={{ color: C.text }}>
                <Value>{p.item_code}</Value>
              </Td>
              <Td>
                <Typed>{p.basis}</Typed>
              </Td>
              <Td style={nowrap}>
                <Value>
                  {p.valid_from} – {p.valid_to || '…'}
                </Value>
              </Td>
              <Td>
                <Btn small variant="ghost" disabled={!home.on} onClick={() => m.product.open(productForm(p))}>
                  EDIT
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function ProductWindow({ m }: { m: QizPage }) {
  const { row: f, change, close } = m.product
  if (!f) return null
  const set = (part: Partial<ProductForm>) => change(x => ({ ...x, ...part }))
  return (
    <FormWindow title={f.id ? 'EDIT PRODUCT' : 'NEW PRODUCT'} busy={m.busy} close={close} save={() => m.saveProduct(f)}>
      <div style={grid}>
        <Field label="PRODUCT" required>
          <PickGoods value={f.item_code} set={item_code => set({ item_code })} />
        </Field>
        <Field label="WHY IT IS ELIGIBLE" required>
          <Input value={f.basis} maxLength={500} onChange={e => set({ basis: e.target.value })} />
        </Field>
        <Field label="VALID FROM" required>
          <Input type="date" value={f.valid_from} onChange={e => set({ valid_from: e.target.value })} />
        </Field>
        <Field label="VALID TO">
          <Input type="date" value={f.valid_to} onChange={e => set({ valid_to: e.target.value })} />
        </Field>
        <Field label="NOTE">
          <Input value={f.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
    </FormWindow>
  )
}
