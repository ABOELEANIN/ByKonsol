import Link from '@/shared/lib/nav'
import { todayIso } from '@/shared/lib/format'
import { C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import { day, STATUS, waitsFor, wayOf, type JobRow, type Kind } from '../lib/provider'
import { Data, Said } from './parts'

const HEADS = ['JOB', 'SHIPMENT', 'CUSTOMER', 'FROM', 'TO', 'EQUIPMENT', 'DATES', 'STATE', 'NEXT', 'DONE BY']
export const link = { color: C.blue, textDecoration: 'none' }

/** What the job waits for: the next step, the next trip, or its end */
function NextOf({ j, kind }: { j: JobRow; kind: Kind }) {
  const said = waitsFor(j, kind)
  if (j.booking)
    return (
      <Link href={`/portal/bookings/${j.booking}`} style={{ ...link, fontWeight: 700 }}>
        <Word>{said}</Word>
      </Link>
    )
  if (said !== 'Next trip') return <Word>{said}</Word>
  const late = !!j.next_trip && j.next_trip < todayIso()
  return (
    <span style={{ color: late ? C.red : undefined }}>
      <Word>{said}</Word> <Value>{j.next_trip}</Value>
      <br />
      <Word>Delivered</Word> <Value>{`${j.delivered} / ${j.trips}`}</Value>
    </span>
  )
}

function Row({ j, kind }: { j: JobRow; kind: Kind }) {
  const [from, to] = wayOf(j, kind)
  return (
    <tr>
      <Td style={nowrap}>
        <Link href={`/provider/jobs/${j.id}`} style={link}>
          <Value>{j.no}</Value>
        </Link>
      </Td>
      <Data>
        {j.ref}
        {j.own_ref && <span style={{ color: C.faint }}> · {j.own_ref}</span>}
      </Data>
      <Data>{j.customer}</Data>
      <Data>{from}</Data>
      <Data>{to}</Data>
      <Data>{j.equipment ?? j.mot}</Data>
      <Td style={nowrap}>
        <Value>{[day(j.etd), day(j.eta)].map(d => d || '—').join(' / ')}</Value>
      </Td>
      <Td>
        <Said of={STATUS[j.status]} />
      </Td>
      <Td>
        <NextOf j={j} kind={kind} />
      </Td>
      <Data>{j.responsible}</Data>
    </tr>
  )
}

/** The jobs of a service provider, the ones that wait for an answer first */
export const JobsTab = ({ jobs, kind }: { jobs: JobRow[]; kind: Kind }) => (
  <Card title="JOBS">
    {jobs.length ? (
      <Table list={`provider-jobs-${kind}`} heads={HEADS}>
        {jobs.map(j => (
          <Row key={j.id} j={j} kind={kind} />
        ))}
      </Table>
    ) : (
      <Empty>No jobs yet</Empty>
    )}
    <div style={{ padding: '10px 16px' }}>
      <Hint>
        A job comes by itself when a customer chooses your organization for a shipment. DATES are the departure and the
        arrival.
      </Hint>
    </div>
  </Card>
)
