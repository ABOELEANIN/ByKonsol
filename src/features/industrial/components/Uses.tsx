import { PickGoods } from '@/features/customs/goods'
import { todayIso } from '@/shared/lib/format'
import { Btn, C, Empty, Field, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Home, Ica } from '../hooks/useIca'
import { useRecipes } from '../hooks/useRecipes'
import { labelIn, PURPOSES } from '../lib/ica'
import { ChoiceField, DayField, FormWindow } from './parts'

/** Which version of a bill of material is used for which purpose. A new choice begins on its day; the old one stays. */
export function Uses({ m, home }: { m: Ica; home: Home }) {
  return (
    <Card
      title="WHICH BILL OF MATERIAL IS USED FOR WHAT"
      right={
        <Btn
          small
          onClick={() => m.use.open({ item_code: '', purpose: 'CUSTOMS', recipe_id: '', valid_from: todayIso() })}
        >
          + SET A PURPOSE
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          One product can have different bills for engineering, manufacturing, costing, customs and origin. A change of
          one leaves the others as they are.
        </Hint>
      </div>
      {home.uses.length === 0 ? (
        <Empty>No purposes set yet.</Empty>
      ) : (
        <Table list="recipes-in-use" heads={['PRODUCT', 'USED FOR', 'BILL OF MATERIAL', 'VALID FROM']}>
          {home.uses.map(u => (
            <tr key={u.id}>
              <Td style={{ color: C.text }}>
                <Value>{u.item_code}</Value>
              </Td>
              <Td>
                <Word>{labelIn(PURPOSES, u.purpose)}</Word>
              </Td>
              <Td>
                <Value>v{u.version}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>{u.valid_from}</Value>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function UseWindow({ m }: { m: Ica }) {
  const { row: f, change, close } = m.use
  const recipes = useRecipes(m.db, f?.item_code ?? '')
  if (!f) return null
  const set = (part: Partial<typeof f>) => change(x => ({ ...x, ...part }))
  return (
    <FormWindow title="PURPOSE OF A BILL OF MATERIAL" busy={m.busy} close={close} save={() => m.saveUse(f)}>
      <div style={grid}>
        <Field label="PRODUCT" required>
          <PickGoods value={f.item_code} set={item_code => set({ item_code, recipe_id: '' })} />
        </Field>
        <ChoiceField label="USED FOR" required value={f.purpose} options={PURPOSES} set={v => set({ purpose: v })} />
        <ChoiceField
          label="BILL OF MATERIAL"
          required
          value={f.recipe_id}
          set={recipe_id => set({ recipe_id })}
          none="Choose a version"
          options={recipes.map(r => ({ value: String(r.recipe_id), label: `v${r.version} · ${r.effective_from}` }))}
        />
        <DayField label="VALID FROM" required value={f.valid_from} set={valid_from => set({ valid_from })} />
      </div>
    </FormWindow>
  )
}
