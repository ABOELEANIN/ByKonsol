'use client'
import { plural } from '@/shared/lib/format'
import type { OrgM } from './useOrganisation'
import { Invites } from './PeopleParts'
import { Badge, Btn, C, Empty, Panel, exo } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { OrgFunction } from './OrgFunction'
import { OrgPerson } from './OrgPerson'
import { NO_FN, LOCK_TIP, meta, Toggle } from './OrganisationClientParts'
import { Sign } from '@/shared/ui/Sign'

type Group = OrgM['groups'][number]
type Dept = NonNullable<Group['dept']>

/** What a department is: mandatory, one of the usual ones, or switched off. */
const DeptBadges = ({ d }: { d: Dept }) => (
  <>
    {d.is_mandatory ? (
      <span title={LOCK_TIP}>
        <Badge color={C.blue}>
          <Sign name="lock" /> MANDATORY
        </Badge>
      </span>
    ) : (
      d.is_default && <Badge color={C.orange}>DEFAULT</Badge>
    )}
    {!d.is_active && <Badge color={C.muted}>SWITCHED OFF</Badge>}
  </>
)

/** Rename, switch off and delete: not for a mandatory department. */
function ChangeDept({ m, d, inUse }: { m: OrgM; d: Dept; inUse: number }) {
  if (d.is_mandatory)
    return (
      <span title={LOCK_TIP} style={{ ...meta, color: C.faint }}>
        <Sign name="lock" /> Cannot be renamed, switched off or deleted
      </span>
    )
  return (
    <>
      <Btn small variant="ghost" color={C.sec} onClick={() => m.setDeptForm({ id: d.id, name: d.name })}>
        RENAME
      </Btn>
      <Btn small variant="ghost" color={d.is_active ? C.amber : C.green} onClick={() => m.toggleDept(d)}>
        {d.is_active ? 'SWITCH OFF' : 'SWITCH ON'}
      </Btn>
      <Btn
        small
        variant="ghost"
        color={C.red}
        disabled={inUse > 0 && !m.isSuperAdmin}
        title={inUse > 0 ? `Blocked: ${inUse} active assignment(s)` : 'Delete'}
        onClick={() => m.setConfirmDept(d)}
      >
        DELETE
      </Btn>
    </>
  )
}

function DeptButtons({ m, d, at, inUse }: { m: OrgM; d: Dept; at: number; inUse: number }) {
  const { depts, move } = m
  return (
    <>
      <Btn
        small
        variant="ghost"
        color={C.sec}
        disabled={at === 0}
        onClick={() => move('department', depts, at, -1)}
        title="Move up"
      >
        ↑
      </Btn>
      <Btn
        small
        variant="ghost"
        color={C.sec}
        disabled={at >= depts.length - 1}
        onClick={() => move('department', depts, at, 1)}
        title="Move down"
      >
        ↓
      </Btn>
      <Btn
        small
        variant="ghost"
        color={C.blue}
        onClick={() => m.setFnForm({ id: null, name: '', department_id: d.id, module_code: '', is_active: true })}
      >
        + FUNCTION
      </Btn>
      <ChangeDept m={m} d={d} inUse={inUse} />
    </>
  )
}

/** The people of a department who have none of its functions, or those who are in no department at all. */
function WithoutFunction({ m, g, people }: { m: OrgM; g: Group; people: OrgM['live'] }) {
  const d = g.dept
  const key = `${g.key}/${NO_FN}`
  const open = m.isOpen(key)
  return (
    <div style={{ border: `1px dashed ${C.border}`, borderRadius: 6, padding: '8px 10px', marginTop: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Toggle open={open} onClick={() => m.flip(key)} label="No function" />
        <span style={{ fontFamily: exo, fontSize: 14, fontWeight: 600, color: C.sec }}>
          {d ? 'In this department, no function here' : 'No department, no function'}
        </span>
        <span style={meta}>{plural(people.length, 'PERSON')}</span>
      </div>
      {open && (
        <div style={{ marginBlock: '6px 0', marginInline: '22px 0' }}>
          {people.map(p => (
            <OrgPerson
              m={m}
              key={p.id}
              p={p}
              k={`${key}/${p.id}`}
              onDetach={d ? () => m.pa.removeDepartment(p.id, d.id) : undefined}
              detachTip={d ? `Take ${p.full_name} out of ${d.name}` : undefined}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function AssignedSteps({ m, d }: { m: OrgM; d: Dept }) {
  const steps = m.assigned[d.id] || []
  if (!steps.length) return null
  return (
    <div style={{ marginTop: 12 }}>
      <div style={meta}>ASSIGNED STEPS</div>
      {steps.map(s => (
        <div key={s.id} style={{ fontFamily: exo, fontSize: 13, color: C.sec, padding: '2px 0' }}>
          {s.step_name}{' '}
          <span style={{ color: C.faint }}>
            · {s.process_name}
            {s.customer && s.customer !== m.companyName ? ` · ${s.customer}` : ''}
          </span>
        </div>
      ))}
    </div>
  )
}

/** Who belongs to a group, and who of them has none of its functions. */
function membersOf(m: OrgM, { dept, items }: Group) {
  if (!dept) return { all: m.unplaced, noFn: m.unplaced }
  const all = m.live.filter(p => m.deptsOf(p).includes(dept.id))
  return { all, noFn: all.filter(p => !items.some(f => (p.function_ids || []).includes(f.id))) }
}

const StepNumbers = ({ active, open }: { active: number; open: number }) => (
  <>
    {' '}
    · <span style={{ color: active > 0 ? C.blue : C.faint }}>{plural(active, 'ASSIGNED STEP')}</span> · {open} OPEN
  </>
)

const stepsOf = (m: OrgM, d: Group['dept']) => (d && m.counts[d.id]) || { active: 0, open: 0 }

/** The line of a department: its name, its numbers and its buttons. */
function GroupHead({ m, g, at, members }: { m: OrgM; g: Group; at: number; members: number }) {
  const d = g.dept
  const open = m.isOpen(g.key)
  const name = d ? d.name : 'Not in a department'
  const steps = stepsOf(m, d)
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '12px 14px',
        borderBottom: open ? `1px solid ${C.border}` : 'none',
        flexWrap: 'wrap',
      }}
    >
      <Toggle open={open} onClick={() => m.flip(g.key)} label={name} />
      <span
        style={{ fontFamily: exo, fontWeight: 700, fontSize: 15, color: d?.is_active === false ? C.faint : C.text }}
      >
        {name}
      </span>
      {d && <DeptBadges d={d} />}
      <span style={meta}>
        {plural(g.items.length, 'FUNCTION')} · {plural(members, 'MEMBER')}
        {d && <StepNumbers {...steps} />}
      </span>
      <span style={{ flex: 1 }} />
      {d && open && <DeptButtons m={m} d={d} at={at} inUse={steps.active} />}
    </div>
  )
}

function GroupPanel({ m, g, at }: { m: OrgM; g: Group; at: number }) {
  const { all, noFn } = membersOf(m, g)
  return (
    <Panel>
      {/* one block for Panel: its head opens it, a fold of Panel's own would hide a department that is drawn open */}
      <>
        <GroupHead m={m} g={g} at={at} members={all.length} />
        {m.isOpen(g.key) && (
          <div style={{ paddingBlock: '4px 14px', paddingInline: '38px 14px' }}>
            {g.items.length === 0 && noFn.length === 0 && (
              <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, paddingTop: 8 }}>
                No functions or members yet.
              </div>
            )}
            {g.items.map((f, fi) => (
              <OrgFunction key={f.id} m={m} g={g} f={f} fi={fi} />
            ))}
            {noFn.length > 0 && <WithoutFunction m={m} g={g} people={noFn} />}
            {g.dept && <AssignedSteps m={m} d={g.dept} />}
          </div>
        )}
      </>
    </Panel>
  )
}

function Groups({ m }: { m: OrgM }) {
  if (m.waiting)
    return (
      <Panel>
        <Waiting why={m.why} again={m.reload} />
      </Panel>
    )
  if (!m.groups.length)
    return (
      <Panel>
        <Empty>NO DEPARTMENTS YET · ADD ONE OR USE RESTORE DEFAULTS</Empty>
      </Panel>
    )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {m.groups.map((g, at) => (
        <GroupPanel key={g.key} m={m} g={g} at={at} />
      ))}
    </div>
  )
}

export default function OrgTree({ m }: { m: OrgM }) {
  const { pa, removed } = m
  return (
    <>
      <Groups m={m} />
      {pa.invites.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <Invites a={pa} />
        </div>
      )}
      {m.showRemoved && removed.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <Panel title={`REMOVED · ${removed.length}`}>
            <div style={{ padding: '4px 14px 10px' }}>
              {removed.map(p => (
                <OrgPerson key={p.id} m={m} p={p} k={`removed/${p.id}`} />
              ))}
            </div>
          </Panel>
        </div>
      )}
    </>
  )
}
