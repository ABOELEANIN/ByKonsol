import { isVehicle, takesVehicles } from '@/shared/lib/vehicles'
import { VehicleCarries, VehicleName } from '@/shared/ui/VehicleName'
import { VehiclePick } from '@/shared/ui/VehiclePick'
import { LoadSign } from '@/shared/ui/LoadSign'
import type { LoadChoices, Quantities } from '../../lib/load'
import { box } from '../detail/fields'
import { dim } from '../detail/TenderRates'
import { cell, List } from './parts'

type Props = {
  list: LoadChoices['equipment'][string]
  form: Quantities
  set: (code: string, qty: string) => void
  /** The mode of transport, for the vehicles of Master Data that fit it */
  mode?: string
}
const Name = ({ code }: { code: string }) =>
  isVehicle(code) ? (
    <>
      <VehicleName code={code} />
      <span style={{ ...dim, display: 'block', whiteSpace: 'normal' }}>
        <VehicleCarries code={code} />
      </span>
    </>
  ) : (
    <span>{code}</span>
  )
const kindOf = (code: string) => (code === 'CBM' ? 'Volume' : 'Weight')

/** The equipment of the mode of transport, several kinds together, each with its quantity and unit */
export function EquipmentBoxes({ list, form, set, mode }: Props) {
  return (
    <>
      <List heads={['EQUIPMENT', 'QTY', 'UOM']}>
        {list.map(e => (
          <tr key={e.code}>
            <td style={{ ...cell, whiteSpace: 'nowrap' }}>
              <LoadSign load={e.code} size={26} /> {e.whole ? <Name code={e.code} /> : kindOf(e.code)}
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
      {takesVehicles(mode) && <VehiclePick mode={mode} pick={code => set(code, form[code] || '1')} />}
    </>
  )
}
