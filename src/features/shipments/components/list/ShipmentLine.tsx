import dynamic from 'next/dynamic'
import Link from 'next/link'
import { MODULE_COLORS } from '@/shared/lib/modules'
import { PlusBox } from '@/shared/ui/Collapse'
import { LoadSign } from '@/shared/ui/LoadSign'
import { Sign } from '@/shared/ui/Sign'
import { datesOf, isMoving, waitsFor, type BoardRow } from '../../lib/board'
import { NEEDS } from '../../lib/load'
import { titleOf } from '../detail/look'
import { dim, LATE, linkButton, text } from './look'

// the forms and cards come only when a shipment is opened
const RequestWork = dynamic(() => import('./RequestWork'))
const JourneyWork = dynamic(() => import('./JourneyWork'))
const StepWork = dynamic(() => import('@/features/work/step').then(m => m.StepWork))

const day = (at: string) => new Date(at).toLocaleDateString()
type Props = { r: BoardRow; tab: string; open: boolean; toggle: () => void; onChange: () => void }

/** What waits, at the end of the line: the step and its date, what a request needs, or when it was finished */
function Standing({ r, tab }: Pick<Props, 'r' | 'tab'>) {
  if (tab === 'REQUEST')
    return r.missing ? (
      <span style={{ ...text, color: '#F97316' }}>{NEEDS[r.missing]}</span>
    ) : (
      <span style={{ ...text, color: '#22C55E' }}>Ready to be loaded</span>
    )
  if (!isMoving(tab)) return <span style={dim}>{r.closed ? day(r.closed) : null}</span>
  return (
    <>
      <span style={{ ...text, display: 'block', fontWeight: 600 }}>{waitsFor(r)}</span>
      {r.due && (
        <span style={{ ...dim, ...(r.late && { color: LATE, fontWeight: 700 }) }}>
          <span>{r.late ? 'LATE' : 'DUE'}</span> <span translate="no">{day(r.due)}</span>
        </span>
      )}
    </>
  )
}

function Head({ r, tab, open, toggle }: Omit<Props, 'onChange'>) {
  const color = MODULE_COLORS[r.module] ?? '#129AF1'
  return (
    <button
      type="button"
      className="byk-ship-line"
      aria-expanded={open}
      onClick={toggle}
      style={{ background: 'none', border: 'none', width: '100%', cursor: 'pointer', textAlign: 'start' }}
    >
      <span style={{ color }}>
        <PlusBox open={open} />
      </span>
      <span style={{ minWidth: 0 }}>
        <span translate="no" style={{ ...text, fontWeight: 700 }}>
          {titleOf(r.ref, r.id)}
          {r.equipment && <span style={{ color: 'var(--byk-sub)', fontWeight: 400 }}>{` ${r.equipment}`}</span>}
        </span>
        {r.by_party && <span style={{ ...dim, display: 'block', color: '#8844F5' }}>CREATED BY THE COUNTERPARTY</span>}
      </span>
      <span translate="no" style={{ ...text, color, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        {r.request && <Sign name="shipping-request" />}
        {r.module} {r.mot && <LoadSign load={r.mot} size={20} />} {r.mot}
      </span>
      <span translate="no" style={{ ...text, color: 'var(--byk-sub)' }}>
        {r.party ?? '—'}
      </span>
      <span>
        <Standing r={r} tab={tab} />
      </span>
    </button>
  )
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div>
    <div style={{ ...dim, fontSize: 11 }}>{label}</div>
    <div translate="no" style={text}>
      {value}
    </div>
  </div>
)

function Facts({ r }: { r: BoardRow }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 32px', marginBottom: 16 }}>
      {(r.pol || r.pod) && <Fact label="ROUTE" value={`${r.pol ?? '—'} → ${r.pod ?? '—'}`} />}
      {datesOf(r).map(([label, value]) => (
        <Fact key={label} label={label} value={value} />
      ))}
      {r.orders.length > 0 && <Fact label="ORDERS" value={r.orders.join(', ')} />}
      <Fact label="CREATED" value={day(r.created)} />
      {r.all > 0 && <Fact label="STEPS DONE" value={`${r.done} / ${r.all}`} />}
    </div>
  )
}

/** What the person has to work on */
function Work({ r, tab, onChange }: Pick<Props, 'r' | 'tab' | 'onChange'>) {
  if (tab === 'REQUEST') return <RequestWork id={r.id} missing={r.missing} />
  if (tab === 'ON_HOLD') return <p style={dim}>This shipment is on hold. It goes on from its own page.</p>
  if (!isMoving(tab)) return null
  // no process of its own: the shipment is at THE JOURNEY
  if (!r.all) return <JourneyWork id={r.id} />
  if (!r.steps.length) return <p style={dim}>No step waits here now.</p>
  return r.steps.map(s => <StepWork open key={s.id} shipmentStepId={s.id} onChange={onChange} />)
}

/** One shipment of the list. It opens under its line, with the data that has to be worked on. */
export function ShipmentLine(p: Props) {
  const { r, open } = p
  const color = MODULE_COLORS[r.module] ?? '#129AF1'
  return (
    <section
      aria-label={titleOf(r.ref, r.id)}
      style={{
        ...{ background: 'var(--byk-surface)', border: '1px solid var(--byk-border)', borderRadius: 10 },
        ...{ borderInlineStart: `3px solid ${color}`, marginBottom: 8, minWidth: 0 },
      }}
    >
      <Head {...p} />
      {open && (
        <div style={{ borderTop: '1px solid var(--byk-border)', padding: '16px 18px' }}>
          <Facts r={r} />
          <Work {...p} />
          <Link href={`/shipments/${r.id}`} style={{ ...linkButton, marginTop: 4 }}>
            {r.request ? 'OPEN THE WHOLE REQUEST' : 'OPEN THE WHOLE SHIPMENT'}
          </Link>
        </div>
      )}
    </section>
  )
}
