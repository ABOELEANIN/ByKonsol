import { useState } from 'react'
import { Fields, type Values } from '@/features/customs/fields'
import { Named, Num, Part, qty } from '@/features/industrial/parts'
import { Input, Td } from '@/shared/ui/kit'
import { Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useYearly'
import { nameOfSource, newShare, shareFields, shareToSave, typedTotal, type SharedOrder } from '../lib/shares'
import { FormWindow } from './parts'

function Form({ m, o }: { m: Loaded; o: SharedOrder }) {
  const [v, setV] = useState<Values>(newShare)
  const put = (part: Values) => setV(x => ({ ...x, ...part }))
  const weights = v.method === 'PROPORTION'
  return (
    <FormWindow
      title="SHARE OF EACH IMPORT"
      busy={m.busy}
      close={m.share.close}
      save={() => m.saveShare(shareToSave(o, v))}
    >
      <Fields specs={shareFields} values={v} set={put} />
      <Part title={`${o.order_no} · ${o.material}`}>
        <Table heads={['DECLARATION', 'REALLY USED', weights ? 'WEIGHT' : 'QUANTITY']}>
          {o.sources.map(s => (
            <tr key={s.source}>
              <Named code={nameOfSource(s)} below={[s.lot_no, s.registered_on].filter(Boolean).join(' · ')} />
              <Num n={s.used} />
              <Td>
                <Input
                  type="number"
                  min={0}
                  step="any"
                  aria-label={nameOfSource(s)}
                  value={v[s.source] ?? ''}
                  onChange={e => put({ [s.source]: e.target.value })}
                />
              </Td>
            </tr>
          ))}
        </Table>
        <p style={{ margin: '8px 0 0' }}>
          <Word>Accepted for this order:</Word> <Value>{`${qty(o.accepted)} ${o.uom ?? ''}`}</Value>
          {!weights && (
            <>
              {' · '}
              <Word>Together:</Word> <Value>{qty(typedTotal(o, v))}</Value>
            </>
          )}
        </p>
      </Part>
    </FormWindow>
  )
}

/** Writing down what each import may have of the accepted quantity */
export function ShareWindow({ m }: { m: Loaded }) {
  const o = m.share.row
  return o && <Form key={`${o.order_id} ${o.material}`} m={m} o={o} />
}
