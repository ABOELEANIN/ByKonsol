'use client'
import { useState } from 'react'
import { Badge, Btn, C, Field, Input, Panel, Select, exo, mono } from '@/shared/ui/kit'
import { SitePlace } from '@/shared/ui/SitePlace'
import { PARTS, complete, optionsOf, rowDetails } from '../lib/orgDetails'
import type { FieldSpec, OrgDetail, Part, Row } from '../lib/orgDetails'
import type { OrgDetails } from './useOrgDetails'

type Change = (key: string, value: string | boolean) => void

export function Check({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontFamily: exo, fontSize: 13, color: C.sec }}>
      <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

function OneField({ f, row, change, m, d }: { f: FieldSpec; row: Row; change: Change; m: OrgDetails; d: OrgDetail }) {
  const value = row[f.key]
  if (f.kind === 'check') return <Check label={f.label} on={!!value} onChange={on => change(f.key, on)} />
  const text = String(value || '')
  return (
    <div style={f.wide ? { gridColumn: '1 / -1' } : undefined}>
      <Field label={f.label} required={f.required}>
        {f.kind === 'choice' ? (
          <Select
            value={text}
            onChange={v => change(f.key, v)}
            options={optionsOf(f.key, d, m.lists)}
            placeholder={text && f.required ? undefined : '—'}
          />
        ) : f.kind === 'place' ? (
          <SitePlace
            tenant={d.card.id}
            country={String(row.country || '')}
            value={text}
            name={String(row.place_name || '')}
            onChange={v => change(f.key, v)}
          />
        ) : (
          <Input value={text} onChange={e => change(f.key, e.target.value)} />
        )}
      </Field>
    </div>
  )
}

function RowForm({ part, start, m, d, close }: RowProps & { start: Row; close: () => void }) {
  const [row, setRow] = useState(start)
  const { fields } = PARTS[part]
  const save = async () => {
    if (await m.save(part, row)) close()
  }
  return (
    <div style={{ padding: 16, borderBottom: `1px solid ${C.border}`, background: C.bg }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        {fields.map(f => (
          <OneField key={f.key} {...{ f, row, m, d }} change={(k, v) => setRow({ ...row, [k]: v })} />
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
        <Btn small variant="ghost" color={C.sec} onClick={close}>
          CANCEL
        </Btn>
        <Btn small disabled={m.busy || !complete(fields, row)} onClick={save}>
          SAVE
        </Btn>
      </div>
    </div>
  )
}

/** One row: what it is, and beside it EDIT and DELETE; deleting asks first. */
function OneRow({ part, row, m, d, edit }: RowProps & { row: Row; edit: () => void }) {
  const [asking, setAsking] = useState(false)
  const name = String((part === 'identifiers' ? row.value : row.name) || '')
  return (
    <div
      role="group"
      aria-label={name}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 12,
        alignItems: 'center',
        padding: '10px 16px',
        borderBottom: `1px solid ${C.border}`,
      }}
    >
      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span style={{ fontFamily: exo, fontWeight: 600, fontSize: 14, color: C.text }}>{name}</span>
          {row.is_hq && <Badge color={C.blue}>HEAD OFFICE</Badge>}
          {row.is_main && <Badge color={C.blue}>MAIN CONTACT</Badge>}
          {row.is_active === false && <Badge color={C.amber}>INACTIVE</Badge>}
        </div>
        <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, marginTop: 3, overflowWrap: 'anywhere' }}>
          {rowDetails(part, row, d, m.lists).map((x, i) => (
            <span key={i}>
              {i > 0 && ' · '}
              <span>{x}</span>
            </span>
          ))}
        </div>
        {row.kept_by && (
          <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginTop: 3 }}>{`Kept by ${row.kept_by}`}</div>
        )}
      </div>
      {asking ? (
        <span role="alert" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span style={{ fontFamily: exo, fontSize: 13, color: C.text }}>{PARTS[part].ask}</span>
          <Btn small variant="ghost" color={C.sec} onClick={() => setAsking(false)}>
            CANCEL
          </Btn>
          <Btn small color={C.red} disabled={m.busy} onClick={() => m.remove(part, row.id || '')}>
            YES, DELETE
          </Btn>
        </span>
      ) : (
        <span style={{ display: 'flex', gap: 8 }}>
          <Btn small variant="ghost" color={C.blue} onClick={edit}>
            EDIT
          </Btn>
          <Btn small variant="ghost" color={C.red} onClick={() => setAsking(true)}>
            DELETE
          </Btn>
        </span>
      )}
    </div>
  )
}

type RowProps = { part: Part; m: OrgDetails; d: OrgDetail }
/** The identifiers, addresses or contacts of an organization, with a form to add or change one. */
export function OrgDetailsRows({ part, m, d }: RowProps) {
  const [open, setOpen] = useState('') // the id of the row that is changed, or 'new'
  const { title, add, blank } = PARTS[part]
  const rows = d[part]
  const close = () => setOpen('')
  return (
    <Panel>
      {/* one block, so that the panel is always open */}
      <div>
        <div
          style={{ display: 'flex', alignItems: 'center', padding: '10px 16px', borderBottom: `1px solid ${C.border}` }}
        >
          <h2 style={{ flex: 1, margin: 0, fontFamily: mono, fontSize: 12, fontWeight: 600, color: C.sec }}>
            {`${title} · ${rows.length}`}
          </h2>
          <Btn small variant="ghost" color={C.green} disabled={open === 'new'} onClick={() => setOpen('new')}>
            {add}
          </Btn>
        </div>
        <div>
          {open === 'new' && <RowForm {...{ part, m, d, close }} start={blank(d.card)} />}
          {rows.map(row =>
            open === row.id ? (
              <RowForm key={row.id} {...{ part, m, d, close }} start={row} />
            ) : (
              <OneRow key={row.id} {...{ part, m, d, row }} edit={() => setOpen(row.id || '')} />
            ),
          )}
          {rows.length === 0 && open !== 'new' && (
            <div style={{ padding: 16, fontFamily: mono, fontSize: 12, color: C.faint }}>NOTHING YET</div>
          )}
        </div>
      </div>
    </Panel>
  )
}
