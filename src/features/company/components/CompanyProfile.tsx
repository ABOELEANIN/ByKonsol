'use client'
// COMPANY PROFILE: what the company does, where and under which law it works, its legal structure, and why it imports and exports.
// Data: core.organizations and core.company_profile via fn_company_profile_get / fn_company_profile_save (docs/adr/0083).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { partyAreasChanged } from '@/infra/i18n/partnerAreas'
import { createClient } from '@/infra/supabase/client'
import { unread } from '@/shared/lib/answers'
import { todayIso } from '@/shared/lib/format'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { SettingsCard } from '@/shared/ui/SettingsCard'
import { Btn, C, Field, Input, Select, useToast } from '@/shared/ui/kit'
import { companyProfileGet, companyProfileSave } from '../data/orgTypes'
import { useCompanyLists } from '../hooks/useCompanyLists'
import { useRegimes } from '../hooks/useRegimes'
import {
  daysOf,
  formOf,
  reminders,
  resting,
  withCapacity,
  withDays,
  withStructure,
  withType,
} from '../lib/companyProfile'
import type { CompanyLists } from '../lib/companyLists'
import type { Profile, ProfileForm } from '../lib/companyProfile'
import SiteAreas from './SiteAreas'

type Change = (next: ProfileForm) => void
type Part = { f: ProfileForm; set: Change; lists: CompanyLists }
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 12 }
const small = { fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)' }
const optionsOf = (list: { code: string; name: string }[]) =>
  list.map(x => ({ value: x.code, label: `${x.code} · ${x.name}` }))

/** Where and under which law the company works; one in a zone also names the zone */
function RegimeFields({ f, set }: Part) {
  const regimes = useRegimes()
  const zone = regimes.some(r => r.code === f.regime && r.side !== 'MAINLAND')
  return (
    <>
      <Field label="OPERATING REGIME">
        <Select
          value={f.regime}
          onChange={regime => set({ ...f, regime })}
          placeholder="— select —"
          options={optionsOf(regimes)}
        />
      </Field>
      {zone && (
        <>
          <Field label="NAME OF THE ZONE" required>
            <Input value={f.zone} maxLength={200} onChange={e => set({ ...f, zone: e.target.value })} />
          </Field>
          <Field label="LICENCE NUMBER">
            <Input value={f.licence} maxLength={100} onChange={e => set({ ...f, licence: e.target.value })} />
          </Field>
        </>
      )}
    </>
  )
}

/** The seven structures are Egyptian: another one, and one of another country, is typed */
function StructureFields({ f, set, lists, egypt }: Part & { egypt: boolean }) {
  return (
    <>
      {egypt && (
        <Field label="LEGAL STRUCTURE">
          <Select
            value={f.legal_structure}
            onChange={code => set(withStructure(f, code))}
            options={[{ value: '', label: 'Other' }, ...optionsOf(lists.structures)]}
          />
        </Field>
      )}
      {!f.legal_structure && (
        <Field label={egypt ? 'OTHER LEGAL STRUCTURE' : 'LEGAL STRUCTURE'}>
          <Input
            value={f.legal_structure_other}
            maxLength={200}
            onChange={e => set({ ...f, legal_structure_other: e.target.value })}
          />
        </Field>
      )}
    </>
  )
}

function Capacities({ f, set, lists }: Part) {
  return (
    <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <legend style={{ ...small, padding: 0, marginBottom: 8 }}>
        In which capacity does the organization import and export? Choose all that apply.
      </legend>
      <div style={{ ...grid, gap: 4 }}>
        {lists.capacities.map(c => (
          <label key={c.code} style={{ ...small, display: 'flex', gap: 8, alignItems: 'center', minHeight: 32 }}>
            <input
              type="checkbox"
              checked={f.capacities.includes(c.code)}
              onChange={() => set(withCapacity(f, c.code))}
            />
            <strong translate="no" style={{ color: C.text }}>
              {c.code}
            </strong>
            <span translate="no">{c.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** From when until when each chosen capacity counts */
function CapacityDays({ f, set }: Part) {
  if (!f.capacities.length) return null
  const day = (code: string, key: 'from' | 'to', label: string) => (
    <Field label={label}>
      <Input
        type="date"
        value={daysOf(f, code)[key]}
        onChange={e => set(withDays(f, code, { [key]: e.target.value }))}
      />
    </Field>
  )
  const over = resting(f, todayIso())
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={small}>Without a last day a capacity counts until you take it away.</div>
      {f.capacities.map(code => (
        <div key={code} style={{ ...grid, alignItems: 'end' }}>
          <strong translate="no" style={{ ...small, color: C.text, alignSelf: 'center' }}>
            {code}
          </strong>
          {day(code, 'from', 'FIRST DAY')}
          {day(code, 'to', 'LAST DAY')}
        </div>
      ))}
      {over.length > 0 && (
        <div role="status" style={{ ...small, color: '#F97316' }}>
          <span>New shipments are not offered these capacities today:</span>{' '}
          <span translate="no">{over.join(', ')}</span>
        </div>
      )}
    </div>
  )
}

function Registers({ f, set }: Part) {
  const text = (key: 'importers_no' | 'exporters_no', label: string) => (
    <Field label={label}>
      <Input value={f[key]} maxLength={100} onChange={e => set({ ...f, [key]: e.target.value })} />
    </Field>
  )
  const day = (key: 'importers_until' | 'exporters_until', label: string) => (
    <Field label={label}>
      <Input type="date" value={f[key]} onChange={e => set({ ...f, [key]: e.target.value })} />
    </Field>
  )
  return (
    <div style={grid}>
      {text('importers_no', 'IMPORTERS REGISTER NUMBER')}
      {day('importers_until', 'IMPORTERS REGISTER VALID UNTIL')}
      {text('exporters_no', 'EXPORTERS REGISTER NUMBER')}
      {day('exporters_until', 'EXPORTERS REGISTER VALID UNTIL')}
    </div>
  )
}

type FormProps = { saved: Profile; busy: boolean; save: (f: ProfileForm) => void }
function ProfileFields({ saved, busy, save }: FormProps) {
  const lists = useCompanyLists()
  const [f, set] = useState(() => formOf(saved))
  const part = { f, set, lists }
  const said = saved.egypt ? reminders(f, lists, todayIso()) : []
  return (
    <div style={{ padding: '14px 20px 18px', display: 'grid', gap: 16 }}>
      <div style={grid}>
        <Field label="MAIN BUSINESS">
          <Select
            value={f.org_type}
            onChange={code => set(withType(f, code, lists))}
            placeholder="— select —"
            options={optionsOf(lists.types)}
          />
        </Field>
        {saved.egypt && <RegimeFields {...part} />}
        <StructureFields {...part} egypt={saved.egypt} />
      </div>
      <Capacities {...part} />
      <CapacityDays {...part} />
      {saved.egypt && <Registers {...part} />}
      {said.map(s => (
        <div key={s} role="status" style={{ ...small, color: '#F97316' }}>
          {s}
        </div>
      ))}
      <div>
        <Btn small disabled={busy || JSON.stringify(f) === JSON.stringify(formOf(saved))} onClick={() => save(f)}>
          SAVE
        </Btn>
      </div>
    </div>
  )
}

/** Settings page card. The Logistics Manager of the organization sees it, and the Portal Super Admin for the `company` they picked. */
export default function CompanyProfile({ company }: { company?: string }) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [saved, setSaved] = useState<Profile | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const got = await companyProfileGet(supabase, { p_company: company })
    setWhy(unread(got))
    setSaved(got.data as Profile | null)
  }, [company, supabase])
  useEffect(() => {
    void load()
  }, [load])
  async function save(f: ProfileForm) {
    setBusy(true)
    const { data, error } = await companyProfileSave(supabase, { p_company: company ?? null, p: f })
    setBusy(false)
    if (error) return flash(error.message, false)
    // the cards of the modules say how well each one fits this company
    window.dispatchEvent(new CustomEvent('byk-modules-changed', { detail: { company, now: data } }))
    partyAreasChanged() // the sign behind the own name follows from the regime
    flash('Saved')
    void load()
  }
  if (why) return <NoAnswer why={why} again={() => void load()} />
  if (!saved) return null
  return (
    <SettingsCard id="company-profile" icon="company-profile-settings" title="COMPANY PROFILE">
      <ProfileFields key={JSON.stringify(saved)} {...{ saved, busy }} save={f => void save(f)} />
      {saved.egypt && !company && (
        <div style={{ padding: '0 20px 18px' }}>
          <SiteAreas />
        </div>
      )}
      {node}
    </SettingsCard>
  )
}
