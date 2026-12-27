import { useState } from 'react'
import { Btn, Field, Input } from '@/shared/ui/kit'
import type { Comparison, Sent } from '../../lib/comparison'
import { Moment } from '../detail/fields'
import { font } from '../detail/look'
import { dim, Said } from '../detail/TenderRates'

const STATUS = {
  SENT: ['Waits for approval', '#F97316'],
  APPROVED: ['Approved', '#22C55E'],
  REFUSED: ['Refused', '#EF4444'],
  CANCELLED: ['Cancelled', 'var(--byk-dim)'],
} as const
const WHY = {
  OWN: 'You prepared this: another person has to approve it',
  FOR_PREPARER: 'You stand in for the person who prepared this: another manager has to decide',
  DIRECTOR: 'The Logistics Director approves this',
  OTHER_AREA: 'The Logistics Manager or Director approves this comparison.',
} as const

function One({ sent: x }: { sent: Sent }) {
  const [name, color] = STATUS[x.status]
  return (
    <div style={{ padding: '10px 0', borderBottom: '1px solid var(--byk-border)', fontFamily: font, fontSize: 14 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px' }}>
        <span style={{ fontWeight: 700, color }}>{name}</span>
        <span translate="no">{`${x.provider_name} · ${x.carrier_name}`}</span>
      </div>
      <div style={{ ...dim, marginTop: 4 }}>
        <span>Sent by</span> <span translate="no">{x.by ?? '—'}</span> <Moment at={x.sent} />
      </div>
      {x.status === 'SENT' && (
        <div style={dim}>
          {x.mailed ? 'E-mail sent' : 'No e-mail was sent. The comparison stands on the page APPROVALS.'}
        </div>
      )}
      {x.note && (
        <div style={dim}>
          <span>Why this offer</span>: <span translate="no">{x.note}</span>
        </div>
      )}
      {x.decided && (
        <div style={dim}>
          <span>Decided by</span> <span translate="no">{x.decider ?? '—'}</span> <Moment at={x.decided} />
        </div>
      )}
      {x.reason && (
        <div style={dim}>
          <span>Reason</span>: <span translate="no">{x.reason}</span>
        </div>
      )}
    </div>
  )
}

type Props = { comparison: Comparison; busy: boolean; decide: (ok: boolean, note: string) => void }
/** What was sent for approval, and the buttons of the person who decides */
export function Decisions({ comparison: c, busy, decide }: Props) {
  const [note, setNote] = useState('')
  return (
    <>
      {c.history.map(x => (
        <One key={x.id} sent={x} />
      ))}
      {c.why && <Said text={WHY[c.why]} />}
      {c.decide && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end', marginTop: 16 }}>
          <div style={{ flex: '1 1 280px' }}>
            <Field label="REASON">
              <Input value={note} maxLength={2000} onChange={e => setNote(e.target.value)} />
            </Field>
          </div>
          <Btn disabled={busy} onClick={() => decide(true, note)}>
            APPROVE
          </Btn>
          <Btn variant="ghost" color="#EF4444" disabled={busy || !note.trim()} onClick={() => decide(false, note)}>
            REFUSE
          </Btn>
        </div>
      )}
    </>
  )
}
