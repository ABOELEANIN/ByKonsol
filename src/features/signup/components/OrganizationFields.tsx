'use client'
// The details of one organization in the registration form. A Logistics Director fills in several of these.
import type { ReactNode } from 'react'
import type { FormCountry } from '../lib/phone'
import { useRegimes } from '@/features/company/regimes'
import { inZone, type OrgForm } from '../lib/rules'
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
      {org.country_code === 'EG' && <RegimeFields org={org} set={set} />}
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
