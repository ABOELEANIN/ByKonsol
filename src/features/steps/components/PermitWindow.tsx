import { useMemo } from 'react'
import { Fields, PartySearch } from '@/features/customs/fields'
import { Field } from '@/shared/ui/kit'
import { Hint, RecordWindow } from '@/shared/ui/register'
import type { LoadedPermits } from '../hooks/usePermits'
import { permitFields } from '../lib/permits'

type Props = { v: Record<string, string>; m: LoadedPermits }
/** One permit: who holds it, its paper, its days and what it covers */
export function PermitWindow({ v, m }: Props) {
  const fields = useMemo(() => permitFields(m.home.authorities), [m.home.authorities])
  const set = (part: Record<string, string>) => m.form.change(was => ({ ...was, ...part }))
  return (
    <RecordWindow
      kicker="PERMITS"
      title={v.id ? 'Change the permit' : 'New permit'}
      busy={m.busy}
      close={m.form.close}
      save={() => void m.save(v)}
    >
      <div style={{ display: 'grid', gap: 14 }}>
        <Field label="HOLDER">
          <PartySearch
            value={v.holder_name}
            placeholder="Leave empty when it is our organization"
            pick={(holder, holder_name) => set({ holder, holder_name })}
          />
        </Field>
        <Fields specs={fields} values={v} set={set} />
        <Hint>
          Leave VALID UNTIL empty when the permit has no last day. With a quantity, the app counts what is still left on
          it.
        </Hint>
      </div>
    </RecordWindow>
  )
}
