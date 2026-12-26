import { useState } from 'react'
import { todayIso } from '@/shared/lib/format'
import { Btn, Field } from '@/shared/ui/kit'
import { grid, Hint, Value, Word } from '@/shared/ui/register'
import type { MakingTab } from '../hooks/useMaking'
import { picksFor, pickKey, pickLabel, shareOf, type Making, type Order } from '../lib/making'
import { Day, Quantity } from './OrderForms'
import { Part } from './parts'

const BLANK = { produced: '', typed: {} as Record<string, string> }

/** Products that are ready while the order goes on. The material in them is suggested by quantity and can be changed. */
export function DeliverPart({ t, busy, o }: { t: MakingTab; busy: boolean; o: Order }) {
  const [day, setDay] = useState(todayIso())
  const [{ produced, typed }, setF] = useState(BLANK)
  const inWork = picksFor('RETURN', o, {} as Making).map(p => {
    const share = shareOf(o, Number(produced), p.left)
    return { ...p, key: pickKey(p), qty: typed[pickKey(p)] ?? (share ? String(share) : '') }
  })
  if (!inWork.length) return null
  const deliver = async () => {
    const materials = inWork.map(({ item_code, lot_no, qty }) => ({ item_code, lot_no, qty }))
    if (await t.deliver({ id: o.id, produced, day, materials })) setF(BLANK)
  }
  return (
    <Part title="DELIVER A PART">
      <div style={grid}>
        <Field label="QUANTITY IN THIS PART" required>
          <Quantity value={produced} set={n => setF({ produced: n, typed })} />
        </Field>
        <Field label="DAY">
          <Day value={day} set={setDay} />
        </Field>
      </div>
      <div style={{ margin: '10px 0 6px' }}>
        <Word>Material in this part, of what is in work:</Word>
      </div>
      <div style={grid}>
        {inWork.map(p => (
          <label key={p.key}>
            <Value>{pickLabel(p)}</Value>
            <Quantity value={p.qty} set={n => setF({ produced, typed: { ...typed, [p.key]: n } })} />
          </label>
        ))}
      </div>
      <div style={{ marginTop: 10 }}>
        <Btn small disabled={busy || !produced} onClick={deliver}>
          DELIVER PART
        </Btn>
      </div>
      <Hint>
        The part becomes a finished order with its own number, which can be certified, exported or sold. The rest stays
        in work.
      </Hint>
    </Part>
  )
}
