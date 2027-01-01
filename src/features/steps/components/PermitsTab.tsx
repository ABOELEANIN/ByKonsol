import Link from '@/shared/lib/nav'
import { qty } from '@/features/industrial/parts'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Card, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import { usePermits, type LoadedPermits } from '../hooks/usePermits'
import { leftOn, permitForm, stateOf, type Permit, type ZonePermit } from '../lib/permits'
import { Authority, PermitView } from './PermitView'
import { PermitWindow } from './PermitWindow'

const COLOR: Record<string, string> = { Valid: C.green, 'Too late': C.red, Ended: C.faint }
const left = (p: Permit) => {
  const rest = leftOn(p)
  return rest === null ? '' : `${qty(rest)} ${p.uom ?? ''}`
}

function Line({ p, m }: { p: Permit; m: LoadedPermits }) {
  const state = stateOf(p)
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{p.no}</Value>
      </Td>
      <Td>
        <Authority p={p} all={m.home.authorities} />
      </Td>
      <Td>{p.holder_name ? <Value>{p.holder_name}</Value> : <Word>Our organization</Word>}</Td>
      <Td>
        <Typed>{p.item ?? p.covers}</Typed>
      </Td>
      <Td style={nowrap}>{p.valid_until ? <Value>{p.valid_until}</Value> : <Word>No last day</Word>}</Td>
      <Td style={num}>
        <Value>{left(p)}</Value>
      </Td>
      <Td style={{ color: COLOR[state] }}>
        <Word>{state}</Word>
      </Td>
      <Td>
        <Btn small variant="ghost" onClick={() => m.open(p.id)}>
          OPEN
        </Btn>
      </Td>
    </tr>
  )
}

const ZoneRow = ({ z }: { z: ZonePermit }) => (
  <tr>
    <Td style={{ color: C.text }}>
      <Value>{z.no}</Value>
    </Td>
    <Td>
      <Value>{z.authority}</Value>
    </Td>
    <Td>
      <Word>{z.name}</Word>
    </Td>
    <Td style={nowrap}>{z.valid_until ? <Value>{z.valid_until}</Value> : <Word>No last day</Word>}</Td>
    <Td>
      <Link href={`/customs/files?file=${z.file}`} style={{ color: C.blue, fontSize: 12 }}>
        <Value>{z.shipment}</Value>
      </Link>
    </Td>
  </tr>
)

function Lists({ m }: { m: LoadedPermits }) {
  const { permits, zones, may } = m.home
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Card
        title="PERMITS AND APPROVALS"
        right={
          may && (
            <Btn small onClick={() => m.form.open(permitForm())}>
              + NEW PERMIT
            </Btn>
          )
        }
      >
        {permits.length ? (
          <Table
            list="permits"
            heads={['PERMIT NUMBER', 'AUTHORITY', 'HOLDER', 'WHAT IT COVERS', 'VALID UNTIL', 'REMAINING', 'STATUS', '']}
          >
            {permits.map(p => (
              <Line key={p.id} {...{ p, m }} />
            ))}
          </Table>
        ) : (
          <Empty>
            No permits yet. Enter the permits and approvals of the authorities here, for all kinds of goods.
          </Empty>
        )}
      </Card>
      {zones.length > 0 && (
        <Card title="PERMITS OF THE ZONES">
          <Table
            list="zone-permits"
            heads={['PERMIT NUMBER', 'ZONE AUTHORITY', 'DECLARATION PROCEDURE', 'VALID UNTIL', 'CUSTOMS FILE']}
          >
            {zones.map(z => (
              <ZoneRow key={z.file} z={z} />
            ))}
          </Table>
        </Card>
      )}
    </div>
  )
}

/** The permits and approvals of every authority, and the zone permits that belong to customs files */
export function PermitsTab({ flash }: { flash: (msg: string, ok?: boolean) => void }) {
  const m = usePermits(flash)
  const { home } = m
  if (!home) return <Waiting why={m.why} again={m.load} />
  const all = { ...m, home }
  const p = home.permits.find(x => x.id === m.at)
  return (
    <>
      <NoAnswer why={m.why} again={m.load} />
      {p ? <PermitView p={p} m={all} /> : <Lists m={all} />}
      {m.form.row && <PermitWindow v={m.form.row} m={all} />}
    </>
  )
}
