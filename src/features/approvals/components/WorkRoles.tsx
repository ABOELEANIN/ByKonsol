import { useState } from 'react'
import type { Area } from '@/infra/session/work'
import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, grid, Hint, nowrap, RecordWindow, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useApprovals'
import { useWorkRoles, type Roles } from '../hooks/useWorkRoles'
import { AREAS, GRANT, grantForm, levelsFor, roleName, type Grant, type GrantForm, type Level } from '../lib/workRoles'
import { CustomsOnly } from './CustomsOnly'

const TONE = { good: C.green, open: C.orange, gone: C.faint }

function GrantRow({ m, g }: { m: Roles; g: Grant }) {
  const state = GRANT[g.state]
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{g.name}</Value>
      </Td>
      <Td>
        <Word>{roleName(g.role)}</Word>
      </Td>
      <Td style={nowrap}>
        <Value>{`${g.first_day} – ${g.last_day ?? '…'}`}</Value>
      </Td>
      <Td>
        <Value>{g.by ?? '—'}</Value>
      </Td>
      <Td>
        <Typed>{g.ended_why ?? g.note ?? '—'}</Typed>
      </Td>
      <Td>
        <Badge color={TONE[state.tone]}>{state.label}</Badge>
      </Td>
      <Td>
        {state.tone !== 'gone' && <ReasonButton label="TAKE AWAY" busy={m.busy} run={note => m.take(g.id, note)} />}
      </Td>
    </tr>
  )
}

/** One role and how far it goes in each area; a change counts at once for everybody with the role */
function Rights({ m }: { m: Roles }) {
  const roles = m.home?.roles ?? []
  const [code, setCode] = useState(roles[0]?.code ?? '')
  const role = roles.find(r => r.code === code)
  if (!role) return null
  return (
    <Card title="WHAT A WORK ROLE OPENS">
      <div style={{ padding: 16 }}>
        <Hint>
          Nobody approves their own work, even with the right to approve. A change counts at once for everybody who has
          the role.
        </Hint>
        <Field label="WORK ROLE">
          <Select
            value={code}
            onChange={setCode}
            options={roles.map(r => ({ value: r.code, label: roleName(r.code) }))}
          />
        </Field>
      </div>
      <Table heads={['AREA', 'HOW FAR', '']}>
        {(Object.keys(AREAS) as Area[]).map(area => {
          const right = role.rights[area] ?? { level: 'NONE', standard: 'NONE' }
          return (
            <tr key={area}>
              <Td style={{ color: C.text }}>
                <Word>{AREAS[area]}</Word>
              </Td>
              <Td>
                <Select
                  aria-label={AREAS[area]}
                  value={right.level}
                  disabled={m.busy}
                  onChange={level => void m.setRight(code, area, level as Level)}
                  options={levelsFor(role)}
                />
              </Td>
              <Td>{right.level !== right.standard && <Badge color={C.orange}>Changed by you</Badge>}</Td>
            </tr>
          )
        })}
      </Table>
    </Card>
  )
}

function GiveWindow({ m }: { m: Roles }) {
  const { row: f, change, close } = m.grant
  if (!f || !m.home) return null
  const set = (part: Partial<GrantForm>) => change(x => ({ ...x, ...part }))
  const until = m.home.roles.find(r => r.code === f.role)?.needs_last_day
  return (
    <RecordWindow kicker="WORK ROLES" title="GIVE A ROLE" busy={m.busy} close={close} save={() => m.give(f)}>
      <div style={grid}>
        <Field label="PERSON" required>
          <Select
            value={f.user_id}
            placeholder="Choose a person"
            onChange={user_id => set({ user_id })}
            options={m.home.people.map(p => ({ value: p.id, label: p.name }))}
          />
        </Field>
        <Field label="WORK ROLE" required>
          <Select
            value={f.role}
            placeholder="Choose a role"
            onChange={role => set({ role })}
            options={m.home.roles.map(r => ({ value: r.code, label: roleName(r.code) }))}
          />
        </Field>
        <Field label="FIRST DAY" required>
          <Input type="date" value={f.first_day} onChange={e => set({ first_day: e.target.value })} />
        </Field>
        <Field label="LAST DAY" required={until}>
          <Input type="date" value={f.last_day} onChange={e => set({ last_day: e.target.value })} />
        </Field>
        <Field label="NOTE">
          <Input value={f.note} maxLength={500} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
    </RecordWindow>
  )
}

/** WORK ROLES: which internal user sees, prepares or approves in which area */
export function WorkRoles({ m: page }: { m: Loaded }) {
  const m = useWorkRoles(page.flash)
  if (!m.home) return <Waiting why={m.why} again={m.load} />
  return (
    <>
      <NoAnswer why={m.why} again={m.load} />
      <Card
        title="WHO HAS A WORK ROLE"
        right={
          <Btn small onClick={() => m.grant.open(grantForm(todayIso()))}>
            + GIVE A ROLE
          </Btn>
        }
      >
        <div style={{ padding: '10px 16px' }}>
          <Hint>
            For internal users. Logistics Managers and admins have every right already. For an absence, give the role to
            somebody else until a last day.
          </Hint>
        </div>
        {m.home.grants.length === 0 ? (
          <Empty>Nobody has a work role yet.</Empty>
        ) : (
          <Table list="work-roles" heads={['PERSON', 'WORK ROLE', 'DAYS', 'GIVEN BY', 'NOTE', 'STATUS', '']}>
            {m.home.grants.map(g => (
              <GrantRow key={g.id} m={m} g={g} />
            ))}
          </Table>
        )}
      </Card>
      <div style={{ marginTop: 14 }}>
        <CustomsOnly m={m} />
      </div>
      <div style={{ marginTop: 14 }}>
        <Rights m={m} />
      </div>
      <GiveWindow m={m} />
    </>
  )
}
