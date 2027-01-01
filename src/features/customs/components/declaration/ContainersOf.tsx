import { C, mono } from '@/shared/ui/kit'
import { Hint, Value } from '@/shared/ui/register'
import type { Dec } from '../../lib/customs'

type Props = { all: string[]; dec: Dec; change: (to: (d: Dec) => Dec) => void }
/** The containers this declaration clears: a container leaves customs when all its declarations are released */
export function ContainersOf({ all, dec, change }: Props) {
  const chosen = dec.containers ?? []
  const shown = [...new Set([...all, ...chosen])]
  if (!shown.length) return null
  const press = (no: string, on: boolean) =>
    change(d => ({ ...d, containers: on ? [...chosen, no] : chosen.filter(x => x !== no) }))
  return (
    <fieldset style={{ border: 'none', padding: 0, margin: '16px 0 0' }}>
      <legend style={{ fontFamily: mono, fontSize: 12, color: C.faint, padding: 0 }}>CONTAINERS</legend>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 18px', margin: '8px 0' }}>
        {shown.map(no => (
          <label key={no} style={{ display: 'flex', gap: 8, alignItems: 'center', color: C.sec, fontSize: 13 }}>
            <input type="checkbox" checked={chosen.includes(no)} onChange={e => press(no, e.target.checked)} />
            <Value>{no}</Value>
          </label>
        ))}
      </div>
      <Hint>A container leaves customs when everything declared for it is released.</Hint>
    </fieldset>
  )
}
