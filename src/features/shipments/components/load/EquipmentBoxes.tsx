import { TRUCKS } from '@/shared/lib/loadTypes'
import { LoadSign } from '@/shared/ui/LoadSign'
import type { LoadChoices, Quantities } from '../../lib/load'
import { box } from '../detail/fields'
import { cell, List } from './parts'

type Props = { list: LoadChoices['equipment'][string]; form: Quantities; set: (code: string, qty: string) => void }
const nameOf = (code: string) => TRUCKS.find(t => t.code === code)?.label ?? code
const kindOf = (code: string) => (code === 'CBM' ? 'Volume' : 'Weight')

/** The equipment of the mode of transport, several kinds together, each with its quantity and unit */
export function EquipmentBoxes({ list, form, set }: Props) {
  return (
    <List heads={['EQUIPMENT', 'QTY', 'UOM']}>
      {list.map(e => (
        <tr key={e.code}>
          <td style={{ ...cell, whiteSpace: 'nowrap' }}>
            <LoadSign load={e.code} size={26} /> {e.whole ? <span>{nameOf(e.code)}</span> : kindOf(e.code)}
          </td>
          <td style={cell}>
            <input
              type="number"
              inputMode="decimal"
              aria-label={`QTY ${e.code}`}
              min={0}
              max={e.whole ? 999 : undefined}
              step={e.whole ? 1 : 0.001}
              value={form[e.code] ?? ''}
              onChange={x => set(e.code, x.target.value)}
              style={{ ...box, maxWidth: 160 }}
            />
          </td>
          <td translate="no" style={cell}>
            {e.code}
          </td>
        </tr>
      ))}
    </List>
  )
}
