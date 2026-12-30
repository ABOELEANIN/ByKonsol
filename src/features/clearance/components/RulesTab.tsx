import { labelIn } from '@/features/industrial/parts'
import { ALL_REGIMES } from '@/features/obligations/parts'
import { C, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useFiles'
import { say, type RuleRow, type Verdict } from '../lib/files'
import { CONDITIONS, PURPOSES, ROUTES } from '../lib/words'
import { Sources, VerdictBadge } from './parts'

const SHOWN: Verdict[] = ['ALLOWED', 'CONDITIONAL', 'PENDING']
function Fits({ r }: { r: RuleRow }) {
  if (!Object.keys(r.fits).length) return <VerdictBadge of="PENDING" />
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      {SHOWN.map(verdict => {
        const purposes = Object.keys(r.fits).filter(p => r.fits[p] === verdict)
        if (!purposes.length) return null
        return (
          <div key={verdict}>
            <VerdictBadge of={verdict} />
            <div style={{ fontSize: 12, color: C.muted }}>
              {purposes.sort().map(p => (
                <div key={p}>
                  <Word>{say(PURPOSES, p)}</Word>
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Every route with its condition, its sources and the purposes it can serve */
export function RulesTab({ m }: { m: Loaded }) {
  return (
    <Card title="ROUTES AND RULES">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          The codes are of this app, not of the authority. A purpose that is not named does not belong to the route. No
          rule is approved by a lawyer yet: ask the customs broker before a declaration is sent.
        </Hint>
      </div>
      <Table
        list="customs-routes"
        heads={['CODE', 'ROUTE', 'CUSTOMS REGIME', 'PURPOSES', 'AFTER THE RELEASE', 'SOURCE']}
      >
        {(m.rules ?? []).map(r => (
          <tr key={r.code}>
            <Td style={nowrap}>
              <Value>{r.code}</Value>
            </Td>
            <Td style={{ color: C.text, minWidth: 260 }}>
              <Word>{say(ROUTES, r.code)}</Word>
              <Hint>{say(CONDITIONS, r.code)}</Hint>
            </Td>
            <Td>
              <Word>{r.regime ? labelIn(ALL_REGIMES, r.regime) : 'Not in the app yet'}</Word>
            </Td>
            <Td style={{ minWidth: 200 }}>
              <Fits r={r} />
            </Td>
            <Td>
              <Word>
                {r.built === 'LEDGER'
                  ? 'A module keeps quantities and money'
                  : 'This file keeps the quantities on the tab GOODS, no money'}
              </Word>
            </Td>
            <Td style={{ minWidth: 220 }}>
              <Sources list={r.sources} />
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}
