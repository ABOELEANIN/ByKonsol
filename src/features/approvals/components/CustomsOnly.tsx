import { Badge, Btn, C } from '@/shared/ui/kit'
import { Card, Hint } from '@/shared/ui/register'
import type { Roles } from '../hooks/useWorkRoles'

const ON = {
  ...{ word: 'Only the customs team', color: C.green, variant: 'ghost' as const },
  button: 'LET EVERY INTERNAL USER WRITE',
}
const OFF = {
  ...{ word: 'Every internal user', color: C.orange, variant: 'solid' as const },
  button: 'ONLY THE CUSTOMS TEAM',
}

/** The lock of the customs data: with it only the customs team, the Logistics Manager and the Logistics Director write declarations */
export function CustomsOnly({ m }: { m: Roles }) {
  const lock = m.home?.customs_only
  if (!lock?.module) return null
  const { on, ready } = lock
  const look = on ? ON : OFF
  return (
    <Card title="WHO WRITES CUSTOMS DATA" right={<Badge color={look.color}>{look.word}</Badge>}>
      <div style={{ padding: '12px 16px', display: 'grid', gap: 10, justifyItems: 'start' }}>
        <Hint>
          When this is on, only the customs team changes a declaration, and the ACID or UCRD number has to be confirmed
          before it goes to customs. The Logistics Manager and the Logistics Director do both sides.
        </Hint>
        {!on && !ready && (
          <Hint>
            First give one person a work role that prepares customs work. Another person has to be able to approve it.
          </Hint>
        )}
        <Btn
          small
          variant={look.variant}
          disabled={m.busy || !(on || ready)}
          onClick={() => void m.setCustomsOnly(!on)}
        >
          {look.button}
        </Btn>
      </div>
    </Card>
  )
}
