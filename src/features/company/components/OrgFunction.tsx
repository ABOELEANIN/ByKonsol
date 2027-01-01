'use client'

import Link from '@/shared/lib/nav'
import { plural } from '@/shared/lib/format'
import { Badge, Btn, C, Select, exo, mono } from '@/shared/ui/kit'
import type { OrgGroup } from '../lib/orgTree'
import { OrgPerson } from './OrgPerson'
import { MailboxChip, meta, NO_DEPT, Toggle, type Dept, type Fn } from './OrganisationClientParts'
import type { Person } from '../lib/people'
import type { OrgM } from './useOrganisation'

type FunctionProps = { m: OrgM; g: OrgGroup<Dept, Fn>; f: Fn }

function FunctionActions({ m, g, f, fi, members }: FunctionProps & { fi: number; members: number }) {
  const { depts, move, setFnForm, toggleFn, setConfirm } = m
  return (
    <>
      <Btn
        small
        variant="ghost"
        color={C.sec}
        disabled={fi === 0 || !g.dept}
        onClick={() => move('function', g.items, fi, -1)}
        title="Move up"
      >
        ↑
      </Btn>
      <Btn
        small
        variant="ghost"
        color={C.sec}
        disabled={fi >= g.items.length - 1 || !g.dept}
        onClick={() => move('function', g.items, fi, 1)}
        title="Move down"
      >
        ↓
      </Btn>
      <Btn
        small
        variant="ghost"
        color={C.sec}
        onClick={() =>
          setFnForm({
            id: f.id,
            name: f.name,
            department_id: f.department_id && depts.find(x => x.id === f.department_id) ? f.department_id : NO_DEPT,
            module_code: f.module_code || '',
            is_active: f.is_active,
          })
        }
      >
        EDIT
      </Btn>
      <Btn small variant="ghost" color={f.is_active ? C.amber : C.green} onClick={() => toggleFn(f)}>
        {f.is_active ? 'OFF' : 'ON'}
      </Btn>
      <Btn
        small
        variant="ghost"
        color={C.red}
        disabled={f.steps > 0}
        title={f.steps ? 'Reassign its steps first' : 'Delete'}
        onClick={() =>
          setConfirm({
            id: f.id,
            name: f.name,
            detail:
              [
                members ? `${members} person(s) lose this function.` : '',
                f.mailbox
                  ? `Its shared mailbox ${f.mailbox.email} is disconnected and its emails removed from MyLogistics.`
                  : '',
              ]
                .filter(Boolean)
                .join(' ') || 'Nobody uses it yet.',
          })
        }
      >
        DELETE
      </Btn>
    </>
  )
}

/** The people with this function, and adding one. */
function FunctionPeople({ m, g, f, ppl }: FunctionProps & { ppl: Person[] }) {
  const { live, pa } = m
  const candidates = live.filter(p => p.is_active && !(p.function_ids || []).includes(f.id) && pa.rights(p).change)
  return (
    <div style={{ marginBlock: '6px 0', marginInline: '22px 0' }}>
      {ppl.length === 0 && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, padding: '4px 0' }}>
          Nobody has this function yet.
        </div>
      )}
      {ppl.map(p => (
        <OrgPerson
          m={m}
          key={p.id}
          p={p}
          k={`${g.key}/${f.id}/${p.id}`}
          onDetach={() =>
            pa.setFunctions(
              p,
              (p.function_ids || []).filter(x => x !== f.id),
              `${p.full_name} taken out of ${f.name}`,
            )
          }
          detachTip={`Take ${p.full_name} out of ${f.name}`}
        />
      ))}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
        {candidates.length > 0 && (
          <Select
            value=""
            onChange={v => {
              const p = live.find(x => x.id === v)
              if (p) pa.addToFunction(p, f.id, g.dept?.id || null)
            }}
            placeholder="+ add a person to this function…"
            options={candidates.map(p => ({ value: p.id, label: p.full_name }))}
            style={{ padding: '5px 8px', fontSize: 13, minWidth: 260 }}
          />
        )}
        {pa.grantable.length > 0 && (
          <Btn small variant="ghost" color={C.blue} onClick={() => pa.openAdd({ deptId: g.dept?.id, fnId: f.id })}>
            + NEW PERSON
          </Btn>
        )}
      </div>
    </div>
  )
}

/** One function, folded or open, with its people. */
export function OrgFunction({ m, g, f, fi }: FunctionProps & { fi: number }) {
  const { isOpen, flip, holders } = m
  const k = `${g.key}/${f.id}`
  const o = isOpen(k)
  const ppl = holders(f.id)
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 6, padding: '8px 10px', marginTop: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Toggle open={o} onClick={() => flip(k)} label={f.name} />
        <span style={{ fontFamily: exo, fontSize: 14, fontWeight: 600, color: f.is_active ? C.text : C.faint }}>
          {f.name}
        </span>
        {f.module_code && <span style={{ fontFamily: mono, fontSize: 12, color: C.blue }}>{f.module_code}</span>}
        {!f.is_active && <Badge color={C.muted}>OFF</Badge>}
        <span style={meta}>
          {plural(ppl.length, 'MEMBER')} · {plural(f.steps, 'ASSIGNED STEP')}
        </span>
        <MailboxChip m={f.mailbox} />
        {!f.mailbox && (
          <Link href={`/settings?open=e-mail#fn-${f.id}`} style={{ fontFamily: mono, fontSize: 12, color: C.blue }}>
            CONNECT
          </Link>
        )}
        <span style={{ flex: 1 }} />
        <FunctionActions m={m} g={g} f={f} fi={fi} members={ppl.length} />
      </div>
      {o && <FunctionPeople m={m} g={g} f={f} ppl={ppl} />}
    </div>
  )
}
