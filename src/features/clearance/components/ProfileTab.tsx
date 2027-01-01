import Link from '@/shared/lib/nav'
import { GUARANTEE_KINDS } from '@/features/claims/parts'
import { Fields } from '@/features/customs/fields'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, num, RecordWindow, Table, Typed, Value, Word } from '@/shared/ui/register'
import { useProfile, type ProfilePage } from '../hooks/useProfile'
import {
  allNamed,
  alwaysNames,
  ELSEWHERE,
  fieldsOf,
  formOf,
  KINDS,
  named,
  nameOf,
  SIDES,
  STATES,
  type Authorization,
  type Profile,
} from '../lib/profile'

const go: React.CSSProperties = { color: C.blue, fontSize: 13, fontWeight: 600 }
const inside: React.CSSProperties = { padding: '12px 14px', display: 'grid', gap: 10 }
const COLORS = { VALID: C.green, LATER: C.amber, EXPIRED: C.red, ENDED: C.faint }

/** Who the company is: read from COMPANY PROFILE, so that it is answered only once */
function Company({ p }: { p: Profile }) {
  const rows: [string, string][] = [
    ['LEGAL STRUCTURE', named(p.structure)],
    ['BUSINESS TYPE', named(p.business)],
    ['OPERATING REGIME', [named(p.regime), p.zone].filter(Boolean).join(' · ')],
    ['IMPORTS AS', allNamed(p.imports)],
    ['EXPORTS AS', allNamed(p.exports)],
  ]
  return (
    <Card
      title="THE COMPANY"
      right={
        <Link href="/settings?open=company-profile" style={go}>
          COMPANY PROFILE
        </Link>
      }
    >
      <Table heads={['LEVEL', 'ANSWER']}>
        {rows.map(([label, value]) => (
          <tr key={label}>
            <Td style={nowrap}>
              <Word>{label}</Word>
            </Td>
            <Td style={{ color: C.text }}>{value ? <Value>{value}</Value> : <Word>Not answered yet</Word>}</Td>
          </tr>
        ))}
        <tr>
          <Td style={nowrap}>
            <Word>CUSTOMS SIDE</Word>
          </Td>
          <Td style={{ color: C.text }}>
            <Word>{p.side ? SIDES[p.side] : 'Not answered yet'}</Word>
          </Td>
        </tr>
      </Table>
    </Card>
  )
}

function Row({ a, p, m }: { a: Authorization; p: Profile; m: ProfilePage }) {
  const ended = a.state === 'ENDED'
  return (
    <tr style={{ opacity: ended ? 0.6 : 1 }}>
      <Td style={{ color: C.text }}>
        <Word>{nameOf(p, a)}</Word>
      </Td>
      <Td style={nowrap}>
        <Value>{a.number ?? '—'}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{a.valid_from ?? '—'}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{a.valid_until ?? '—'}</Value>
      </Td>
      <Td>
        <Value>{a.document_ref ?? '—'}</Value>
      </Td>
      <Td>
        <Badge color={COLORS[a.state]}>{STATES[a.state]}</Badge> <Typed>{a.ended_why ?? a.note}</Typed>
      </Td>
      <Td>
        {p.may && !ended && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Btn small variant="ghost" disabled={m.busy} onClick={() => m.form.open(formOf(a.kind, a))}>
              EDIT
            </Btn>
            <ReasonButton busy={m.busy} label="END" run={note => m.end(a.id, note)} />
          </div>
        )}
      </Td>
    </tr>
  )
}
function Lines({ of, p, m }: { of: (typeof KINDS)[number]; p: Profile; m: ProfilePage }) {
  const rows = p.rows.filter(a => a.kind === of.kind)
  return (
    <Card
      title={of.title}
      right={
        p.may && (
          <Btn small variant="ghost" disabled={m.busy} onClick={() => m.form.open(formOf(of.kind))}>
            {of.add}
          </Btn>
        )
      }
    >
      {of.kind === 'PROCEDURE' && (
        <div style={inside}>
          <div>
            <Word>This company always has:</Word>{' '}
            {alwaysNames(p).map(name => (
              <div key={name} style={{ color: C.text }}>
                <Word>{name}</Word>
              </div>
            ))}
          </div>
          <Hint>
            A shipment can still use another procedure. It then says that an approval is required, and asks for the
            reason.
          </Hint>
        </div>
      )}
      {rows.length ? (
        <Table
          list={`customs-profile-${of.kind.toLowerCase()}`}
          heads={[of.about, 'NUMBER', 'VALID FROM', 'LAST DAY', 'PAPER', 'STATE', '']}
        >
          {rows.map(a => (
            <Row key={a.id} a={a} p={p} m={m} />
          ))}
        </Table>
      ) : (
        <Empty>{of.none}</Empty>
      )}
      {of.kind === 'REGISTRATION' && <Elsewhere p={p} />}
    </Card>
  )
}
/** Registers and licences stay where they are kept; here they are only shown */
function Elsewhere({ p }: { p: Profile }) {
  if (!p.elsewhere.length) return null
  return (
    <Table heads={['KEPT ON ANOTHER PAGE', 'NUMBER', 'LAST DAY']}>
      {p.elsewhere.map(x => (
        <tr key={x.kind + x.number}>
          <Td>
            <Link href={ELSEWHERE[x.kind].page} style={go}>
              {ELSEWHERE[x.kind].label}
            </Link>
          </Td>
          <Td>
            <Value>{x.number}</Value>
          </Td>
          <Td style={nowrap}>
            <Value>{x.until ?? '—'}</Value>
          </Td>
        </tr>
      ))}
    </Table>
  )
}
function Securities({ p }: { p: Profile }) {
  return (
    <Card
      title="FINANCIAL SECURITIES"
      right={
        <Link href="/customs/claims" style={go}>
          {'GUARANTEES & CLAIMS'}
        </Link>
      }
    >
      {p.securities.length ? (
        <Table heads={['KIND', 'NUMBER OF THEM', 'AMOUNT']}>
          {p.securities.map(s => (
            <tr key={s.kind + s.currency}>
              <Td>
                <Word>{GUARANTEE_KINDS.find(k => k.value === s.kind)?.label ?? s.kind}</Word>
              </Td>
              <Td style={num}>
                <Value>{s.n}</Value>
              </Td>
              <Td style={num}>
                <Value>{`${s.amount.toLocaleString('en-US')} ${s.currency}`}</Value>
              </Td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty>No guarantee, deposit or credit facility yet.</Empty>
      )}
    </Card>
  )
}

/** CUSTOMS PROFILE: everything that decides which customs regimes a shipment of this company can use */
export function ProfileTab({ flash }: { flash: (msg: string, ok?: boolean) => void }) {
  const m = useProfile(flash)
  const { profile: p, form } = m
  if (!p) return <Waiting why={m.why} again={m.load} />
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <NoAnswer why={m.why} again={m.load} />
      <Company p={p} />
      {KINDS.map(of => (
        <Lines key={of.kind} of={of} p={p} m={m} />
      ))}
      <Securities p={p} />
      {form.row && (
        <RecordWindow
          kicker="CUSTOMS PROFILE"
          title={form.row.id ? nameOf(p, form.row as Pick<Authorization, 'kind' | 'code'>) : 'NEW LINE'}
          busy={m.busy}
          close={form.close}
          save={() => void m.save(form.row ?? {})}
        >
          <Fields
            specs={fieldsOf(p, form.row)}
            values={form.row}
            set={part => form.change(was => ({ ...was, ...part }))}
          />
        </RecordWindow>
      )}
    </div>
  )
}
