import { C, Input } from '@/shared/ui/kit'
import { Hint } from '@/shared/ui/register'
import type { Cargo, Size } from '../../lib/readPapers'
import { Field, grid } from '../detail/fields'

const BOXES: [Size, string][] = [
  ['gross_kg', 'GROSS WEIGHT (KGM)'],
  ['net_kg', 'NET WEIGHT (KGM)'],
  ['volume_m3', 'VOLUME (CBM)'],
  ['packages', 'PACKAGES'],
]

type Props = { cargo: Cargo; differs: Size[]; set: (size: Size, value: string) => void }
/** Weight and volume as the packing list says them: who asks for the shipment checks them, and they go with the shipping request */
export function PackingBoxes({ cargo, differs, set }: Props) {
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <Hint>Check these numbers. They are saved with the shipping request for the Logistics team.</Hint>
      <div style={grid}>
        {BOXES.map(([size, label]) => (
          <Field key={size} label={label}>
            <Input
              type="number"
              min={0}
              step={size === 'packages' ? 1 : 'any'}
              value={cargo[size]}
              onChange={e => set(size, e.target.value)}
            />
            {!cargo[size] && <span style={{ color: C.amber, fontSize: 12 }}>Not found on the packing list</span>}
            {differs.includes(size) && (
              <span style={{ color: C.amber, fontSize: 12 }}>
                The total of the packing list is not the sum of its lines
              </span>
            )}
          </Field>
        ))}
      </div>
    </div>
  )
}
