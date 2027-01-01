'use client'
// The details of one organization in the registration form. A Logistics Director fills in several of these.
import type { ReactNode } from 'react'
import type { FormCountry } from '../lib/phone'
import { useCompanyLists, useRegimes, type CompanyLists } from '@/features/company/profile'
import { capacitiesOf, inZone, withCapacity, type OrgForm } from '../lib/rules'
import { fieldStyle, Labelled } from './AuthShell'

type SetField = (k: keyof OrgForm) => (e: { target: { value: string } }) => void
/** Where and under which law a company in Egypt works; a company in a zone also names the zone */
function RegimeFields({ org, set }: { org: OrgForm; set: SetField }) {
  const regimes = useRegimes()
  return (
    <>
      <Labelled
        label="Operating regime"
        required
        hint="It decides which customs rules and modules fit your organization"
      >
        <select style={fieldStyle} translate="no" value={org.operating_regime} onChange={set('operating_regime')}>
          <option value="" />
          {regimes.map(r => (
            <option key={r.code} value={r.code}>
              {r.name}
            </option>
          ))}
        </select>
      </Labelled>
      {inZone(org.operating_regime) && (
        <>
          <Labelled label="Name of the zone" required>
            <input style={fieldStyle} maxLength={200} value={org.zone_name} onChange={set('zone_name')} />
          </Labelled>
          <Labelled label="Licence number">
            <input
              style={fieldStyle}
              dir="ltr"
              maxLength={100}
              value={org.zone_licence_no}
              onChange={set('zone_licence_no')}
            />
          </Labelled>
        </>
      )}
    </>
  )
}

/** The seven structures are Egyptian: another one, and one of another country, is typed */
function StructureFields({ org, set, lists }: { org: OrgForm; set: SetField; lists: CompanyLists }) {
  const egypt = org.country_code === 'EG'
  return (
    <>
      {egypt && (
        <Labelled label="Legal structure" required>
          <select style={fieldStyle} translate="no" value={org.legal_structure} onChange={set('legal_structure')}>
            <option value="" translate="yes">
              Other
            </option>
            {lists.structures.map(s => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </select>
        </Labelled>
      )}
      {!(egypt && org.legal_structure) && (
        <Labelled
          label={egypt ? 'Other legal structure' : 'Legal structure'}
          required={egypt}
          hint="As it stands in the register of the company"
        >
          <input
            style={fieldStyle}
            maxLength={200}
            value={org.legal_structure_other}
            onChange={set('legal_structure_other')}
          />
        </Labelled>
      )}
    </>
  )
}
type BusinessProps = { org: OrgForm; lists: CompanyLists; onChange: (o: OrgForm) => void }
/** The main business, and the capacities it proposes */
function BusinessFields({ org, lists, onChange }: BusinessProps) {
  const all = lists.capacities.map(c => c.code)
  const choose = (code: string) =>
    onChange({
      ...org,
      org_type: code,
      trade_capacities: lists.types.find(t => t.code === code)?.capacities.join(' ') ?? '',
    })
  return (
    <>
      <Labelled label="Main business" required>
        <select style={fieldStyle} translate="no" value={org.org_type} onChange={e => choose(e.target.value)}>
          <option value="" />
          {lists.types.map(t => (
            <option key={t.code} value={t.code}>
              {t.name}
            </option>
          ))}
        </select>
      </Labelled>
      {org.org_type && (
        <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
          <legend style={{ fontSize: 14, color: 'var(--byk-sub)', marginBottom: 6, padding: 0 }}>
            In which capacity does the organization import and export? Choose all that apply.
          </legend>
          <div
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 4 }}
          >
            {lists.capacities.map(c => (
              <label
                key={c.code}
                style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 36, fontSize: 14 }}
              >
                <input
                  type="checkbox"
                  checked={capacitiesOf(org).includes(c.code)}
                  onChange={() => onChange({ ...org, trade_capacities: withCapacity(org, c.code, all) })}
                />
                <span translate="no">{c.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </>
  )
}

export default function OrganizationFields({
  countries,
  org,
  oddTax,
  onChange,
}: {
  countries: FormCountry[]
  org: OrgForm
  /** The tax ID as last saved does not look like one of its country */
  oddTax: boolean
  onChange: (o: OrgForm) => void
}) {
  const lists = useCompanyLists()
  const set = (k: keyof OrgForm) => (e: { target: { value: string } }) => onChange({ ...org, [k]: e.target.value })
  const c = countries.find(x => x.code === org.country_code)
  const taxHint: ReactNode = c?.tax_format ? (
    <>
      <span translate="no">{c.tax_format}</span>
      {oddTax && (
        <span role="status" style={{ display: 'block', color: '#F59E0B', marginTop: 4 }}>
          This does not look like a tax ID of this country. Please check it
        </span>
      )}
    </>
  ) : (
    "The number on the organization's tax card"
  )
  return (
    <>
      <Labelled label="Organization name" required hint="The legal name, in English letters">
        <input
          style={fieldStyle}
          autoComplete="organization"
          maxLength={200}
          value={org.organization_name}
          onChange={set('organization_name')}
        />
      </Labelled>
      <Labelled label="Organization name in your language">
        <input
          style={fieldStyle}
          maxLength={200}
          value={org.organization_name_local}
          onChange={set('organization_name_local')}
        />
      </Labelled>
      <Labelled label="Country" required>
        <select style={fieldStyle} translate="no" value={org.country_code} onChange={set('country_code')}>
          <option value="" />
          {countries.map(o => (
            <option key={o.code} value={o.code}>
              {o.name}
            </option>
          ))}
        </select>
      </Labelled>
      <Labelled label="Tax ID" required={!c?.no_tax} hint={taxHint}>
        <input style={fieldStyle} dir="ltr" maxLength={40} value={org.tax_id} onChange={set('tax_id')} />
      </Labelled>
      {org.country_code && <BusinessFields {...{ org, lists, onChange }} />}
      {org.country_code === 'EG' && <RegimeFields org={org} set={set} />}
      {org.country_code && <StructureFields {...{ org, set, lists }} />}
      <Labelled label="City">
        <input style={fieldStyle} maxLength={120} value={org.city} onChange={set('city')} />
      </Labelled>
      <Labelled label="Address">
        <input
          style={fieldStyle}
          autoComplete="street-address"
          maxLength={300}
          value={org.address}
          onChange={set('address')}
        />
      </Labelled>
      <Labelled label="Website">
        <input style={fieldStyle} dir="ltr" maxLength={200} value={org.website} onChange={set('website')} />
      </Labelled>
    </>
  )
}
