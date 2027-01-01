'use client'
import Link from '@/shared/lib/nav'
import { useState } from 'react'
import { Btn } from '@/shared/ui/kit'
import { mailTender } from '../../data/shipments'
import { type Tender } from '../../lib/tender'
import { Moment } from './fields'
import { font } from './look'
import { Offers } from './Offers'
import { dim } from './TenderRates'

type Asked = Tender['asked'][number]
const COMPARED = {
  SENT: ['Waits for approval', '#F97316'],
  APPROVED: ['Approved', '#22C55E'],
  REFUSED: ['Refused', '#EF4444'],
} as const

/** How a tender was sent: until when, for what equipment, and who selects the carriers */
export function SentAs({ tender: x }: { tender: Tender }) {
  return (
    <div style={{ ...dim, fontSize: 13, marginTop: 4, display: 'grid', gap: 4 }}>
      <span>
        <span>Answer until</span>: <Moment at={x.due} /> <span>{`(${x.hours} hours)`}</span>
      </span>
      <span>
        <span>Preferred carriers</span>:{' '}
        {x.choice === 'LOGISTICS' ? (
          <span translate="no">{x.preferred.join(', ')}</span>
        ) : (
          <span>The service provider selects up to 3 of the approved carriers</span>
        )}
      </span>
      {x.types.length > 0 && (
        <span>
          <span>Equipment types</span>: <span translate="no">{x.types.map(e => e.code).join(', ')}</span>
        </span>
      )}
    </div>
  )
}

function Answer({ asked: a, open }: { asked: Asked; open: boolean }) {
  return (
    <div role="group" aria-label={a.name} style={{ padding: '10px 0', borderTop: '1px solid var(--byk-border)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', fontFamily: font, fontSize: 14 }}>
        <span translate="no" style={{ fontWeight: 600 }}>
          {a.name}
        </span>
        {a.ref ? (
          <>
            <span style={{ color: '#22C55E' }}>Quote received</span>
            <span translate="no">{a.ref}</span>
            <Moment at={a.answered} />
            {a.late && <span style={{ color: '#F97316', fontWeight: 700 }}>LATE</span>}
          </>
        ) : (
          <>
            <span style={dim}>No quote yet</span>
            {open && <span style={dim}>{a.mailed ? 'E-mail sent' : 'In the portal, no e-mail sent'}</span>}
          </>
        )}
      </div>
      <Offers offers={a.offers} />
    </div>
  )
}

type Props = { shipmentId: string; tender: Tender; may: boolean; onMailed: (providers: string[]) => void }
/** The service providers of a tender that was sent, each with its quote */
export function Answers({ shipmentId, tender: x, may, onMailed }: Props) {
  const [mail, setMail] = useState<'' | 'busy' | 'sent' | 'none'>('')
  const again = async () => {
    setMail('busy')
    const providers = await mailTender(shipmentId, x.id)
    setMail(providers.length ? 'sent' : 'none')
    onMailed(providers)
  }
  return (
    <div style={{ marginTop: 12 }}>
      {x.asked.map(a => (
        <Answer key={a.id} asked={a} open={x.open} />
      ))}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginTop: 8 }}>
        {may && x.compared !== 'APPROVED' && x.asked.some(a => !a.ref) && (
          <Btn small variant="ghost" disabled={mail === 'busy'} onClick={again}>
            SEND THE E-MAIL AGAIN
          </Btn>
        )}
        {x.asked.some(a => a.ref) && (
          <Link
            href={`/shipments/${shipmentId}/comparison/${x.id}`}
            style={{ fontFamily: font, fontSize: 13, fontWeight: 700, color: '#129AF1' }}
          >
            COMPARE THE QUOTES
          </Link>
        )}
        {x.open && x.compared && x.compared !== 'CANCELLED' && (
          <span style={{ ...dim, fontWeight: 700, color: COMPARED[x.compared][1] }}>{COMPARED[x.compared][0]}</span>
        )}
        <span role="status" style={dim}>
          {mail === 'sent' && 'E-mail sent'}
          {mail === 'none' && 'No e-mail was sent. The request stands in the portal of the service providers.'}
        </span>
      </div>
    </div>
  )
}
