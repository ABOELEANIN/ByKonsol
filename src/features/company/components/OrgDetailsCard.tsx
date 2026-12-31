'use client'
import { useState } from 'react'
import { Btn, C, Field, Input, Panel, Select, exo } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { KINDS } from '../lib/orgDetails'
import type { OrgDetail, Row } from '../lib/orgDetails'
import { useCompanyLists } from '../hooks/useCompanyLists'
import { OrgTypeField } from './OrgTypes'
import { Check } from './OrgDetailsRows'
import type { OrgDetails } from './useOrgDetails'
import { useOrgSearch } from './useOrgSearch'

/** The organization it belongs to: found by name or number. */
function GroupField({ row, choose }: { row: Row; choose: (id: string, name: string) => void }) {
  const [search, setSearch] = useState('')
  const { found, why, again } = useOrgSearch(search)
  const pick = (id: string, name: string) => {
    choose(id, name)
    setSearch('')
  }
  return (
    <Field label="BELONGS TO THE GROUP">
      {row.parent_id ? (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 38 }}>
          <span style={{ fontFamily: exo, fontSize: 14, color: C.text }}>{row.parent}</span>
          <Btn small variant="ghost" color={C.red} onClick={() => choose('', '')}>
            REMOVE
          </Btn>
        </div>
      ) : (
        <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name or Tax ID…" />
      )}
      <NoAnswer why={why} again={again} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: found.length ? 8 : 0 }}>
        {found
          .filter(o => o.id !== row.id)
          .slice(0, 8)
          .map(o => (
            <Btn key={o.id} small variant="ghost" color={C.indigo} onClick={() => pick(o.id, o.name)}>
              {o.name}
            </Btn>
          ))}
      </div>
    </Field>
  )
}

/** The legal structure: one of the seven of Egypt, or typed as it stands in the company's own register */
function StructureFields({ row, set }: { row: Row; set: (part: Row) => void }) {
  const { structures } = useCompanyLists()
  const egypt = row.country === 'EG'
  const code = String(row.legal_structure || '')
  return (
    <>
      {(egypt || code) && (
        <Field label="LEGAL STRUCTURE">
          <Select
            value={code}
            onChange={legal_structure => set({ legal_structure, legal_structure_other: '' })}
            options={[
              { value: '', label: 'Other' },
              ...structures.map(s => ({ value: s.code, label: `${s.code} · ${s.name}` })),
            ]}
          />
        </Field>
      )}
      {!code && (
        <Field label={egypt ? 'OTHER LEGAL STRUCTURE' : 'LEGAL STRUCTURE'}>
          <Input
            value={String(row.legal_structure_other || '')}
            maxLength={200}
            onChange={e => set({ legal_structure_other: e.target.value })}
          />
        </Field>
      )}
    </>
  )
}

/** Names, country, type and the general e-mail and telephone of an organization. */
export function OrgDetailsCard({ m, d }: { m: OrgDetails; d: OrgDetail }) {
  const [row, setRow] = useState<Row>(d.card)
  const set = (part: Row) => setRow(r => ({ ...r, ...part }))
  const input = (key: string, label: string, required = false) => (
    <Field label={label} required={required}>
      <Input value={String(row[key] || '')} onChange={e => set({ [key]: e.target.value })} />
    </Field>
  )
  return (
    <Panel>
      <div style={{ padding: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          {input('name', 'LEGAL NAME', true)}
          {input('local', 'LOCAL LEGAL NAME')}
          {input('trade', 'TRADE NAME')}
          {input('trade_local', 'LOCAL TRADE NAME')}
          <Field label="COUNTRY">
            <Select
              value={String(row.country || '')}
              onChange={country => set({ country })}
              options={m.lists.countries}
              placeholder={row.country ? undefined : '—'}
            />
          </Field>
          <OrgTypeField value={String(row.org_type || '')} edit onChange={org_type => set({ org_type })} />
          <Field label="KIND OF ORGANIZATION">
            <Select value={String(row.kind || '')} onChange={kind => set({ kind })} options={KINDS} />
          </Field>
          <StructureFields {...{ row, set }} />
          <GroupField row={row} choose={(parent_id, parent) => set({ parent_id, parent })} />
          {input('email', 'EMAIL')}
          {input('phone', 'PHONE')}
          <Check label="Active" on={!!row.is_active} onChange={is_active => set({ is_active })} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
          <Btn disabled={m.busy || !String(row.name || '').trim()} onClick={() => m.save('card', row)}>
            SAVE DETAILS
          </Btn>
        </div>
      </div>
    </Panel>
  )
}
