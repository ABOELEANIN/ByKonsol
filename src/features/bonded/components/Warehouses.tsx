import { Fields, type Values } from '@/features/customs/fields'
import { PlacePicker } from '@/features/customs/places'
import { labelIn } from '@/features/industrial/parts'
import { Badge, Btn, C, Empty, Field } from '@/shared/ui/kit'
import { Fact } from '@/shared/ui/Fact'
import { Fold } from '@/shared/ui/Fold'
import { PaperList } from '@/shared/ui/PaperList'
import { Card, grid, Hint, Typed, Value, Word } from '@/shared/ui/register'
import type { Bonded } from '../hooks/useBonded'
import { inside, KINDS, PAPERS, warehouseFields, warehouseForm, type Home, type Warehouse } from '../lib/bonded'
import { FormWindow, LastDay } from './parts'

const Row = ({ w, m, h }: { w: Warehouse; m: Bonded; h: Home }) => (
  <Fold
    line={
      <>
        <strong style={{ color: C.text }}>
          <Typed>{w.name}</Typed>
        </strong>
        <Badge color={w.ended_on ? C.faint : C.green}>{w.ended_on ? 'Not in use' : labelIn(KINDS, w.kind)}</Badge>
        <span>
          <Word>Licence:</Word> <Value>{w.licence_no}</Value> <LastDay day={w.licence_until} today={h.today} />
        </span>
        <Word>{`Kinds of goods in it: ${inside(h, w.id).length}`}</Word>
      </>
    }
  >
    <div style={grid}>
      <Fact label="Company that runs it">{w.run_by ?? '—'}</Fact>
      <Fact label="Customs office">{w.customs_office ?? '—'}</Fact>
      <Fact label="Address" typed>
        {w.address ?? '—'}
      </Fact>
      <Fact label="Guarantee">
        {w.guarantee_no ?? '—'} {w.guarantee_no && <LastDay day={w.guarantee_until} today={h.today} />}
      </Fact>
    </div>
    <Typed>{[w.ended_on, w.ended_why, w.note].filter(Boolean).join(' · ')}</Typed>
    {h.may && (
      <div>
        <Btn small variant="ghost" onClick={() => m.warehouse.open(warehouseForm(w))}>
          CHANGE
        </Btn>
      </div>
    )}
    <PaperList
      papers={w.papers}
      kinds={PAPERS}
      label="Paper of the warehouse"
      empty="No papers yet. Add the licence of the warehouse."
      closed={!h.may}
      work={m.papers('WAREHOUSE', w.id)}
    />
  </Fold>
)

function WarehouseWindow({ m, h }: { m: Bonded; h: Home }) {
  const v = m.warehouse.row
  if (!v) return null
  const set = (part: Values) => m.warehouse.change(x => ({ ...x, ...part }))
  return (
    <FormWindow
      title="CUSTOMS BONDED WAREHOUSE"
      busy={m.busy}
      close={m.warehouse.close}
      save={() => m.saveWarehouse(v)}
    >
      <Fields specs={warehouseFields(h)} values={v} set={set} />
      <div style={{ marginTop: 12 }}>
        <Field label="CUSTOMS OFFICE">
          <PlacePicker
            role="POF_IMPORT"
            value={v.customs_office ?? ''}
            onChange={customs_office => set({ customs_office })}
          />
        </Field>
      </div>
    </FormWindow>
  )
}

/** Public and private customs warehouses, each with its licence and its guarantee */
export const Warehouses = ({ m, h }: { m: Bonded; h: Home }) => (
  <Card
    title="WAREHOUSES"
    right={
      h.may && (
        <Btn small onClick={() => m.warehouse.open(warehouseForm())}>
          + WAREHOUSE
        </Btn>
      )
    }
  >
    <div style={{ padding: '10px 14px' }}>
      <Hint>
        Public warehouses are run by public companies and private ones by private companies, both under the supervision
        of customs. Goods come into a warehouse only while its licence is valid.
      </Hint>
    </div>
    {h.warehouses.length ? (
      h.warehouses.map(w => <Row key={w.id} {...{ w, m, h }} />)
    ) : (
      <Empty>No warehouse yet.</Empty>
    )}
    <WarehouseWindow m={m} h={h} />
  </Card>
)
