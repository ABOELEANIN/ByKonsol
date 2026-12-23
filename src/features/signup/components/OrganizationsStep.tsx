'use client'
// Second step of the registration form: one organization for a Logistics Manager, several for a Logistics Director.
import { EMPTY_ORG, MAX_ORGS, type OrgForm } from '../lib/rules'
import type { FormCountry } from '../lib/phone'
import { plainBtn } from './AuthShell'
import OrganizationFields from './OrganizationFields'

export default function OrganizationsStep({
  countries,
  orgs,
  director,
  odd,
  onChange,
}: {
  countries: FormCountry[]
  orgs: OrgForm[]
  director: boolean
  /** Which organizations have a tax ID that does not look like one of their country */
  odd: number[]
  onChange: (f: (orgs: OrgForm[]) => OrgForm[]) => void
}) {
  const change = (i: number) => (o: OrgForm) => onChange(all => all.map((x, j) => (j === i ? o : x)))
  if (!director)
    return <OrganizationFields countries={countries} org={orgs[0]} oddTax={odd.includes(0)} onChange={change(0)} />
  return (
    <>
      {orgs.map((o, i) => (
        <section
          key={i}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            border: '1px solid var(--byk-border)',
            borderRadius: 8,
            padding: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <h2 style={{ flex: 1, margin: 0, fontSize: 15, fontWeight: 600, color: 'var(--byk-text)' }}>
              <span>Organization</span> <span translate="no">{i + 1}</span>
            </h2>
            {i > 0 && (
              <button
                type="button"
                style={{ ...plainBtn, width: 'auto', padding: '0 14px' }}
                onClick={() => onChange(all => all.filter((_, j) => j !== i))}
              >
                Remove
              </button>
            )}
          </div>
          <OrganizationFields countries={countries} org={o} oddTax={odd.includes(i)} onChange={change(i)} />
        </section>
      ))}
      {orgs.length < MAX_ORGS && (
        <button
          type="button"
          style={plainBtn}
          onClick={() => onChange(all => [...all, { ...EMPTY_ORG, country_code: all[0].country_code }])}
        >
          Add another organization
        </button>
      )}
    </>
  )
}

/** The organizations as the last step shows them */
export function ReviewOrganizations({ countries, orgs }: { countries: FormCountry[]; orgs: OrgForm[] }) {
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
      {orgs.map((o, i) => (
        <li
          key={i}
          style={{
            border: '1px solid var(--byk-border)',
            borderRadius: 6,
            padding: '10px 14px',
            fontSize: 14,
            lineHeight: 1.6,
            color: 'var(--byk-text)',
            overflowWrap: 'anywhere',
          }}
        >
          <div translate="no" style={{ fontWeight: 600 }}>
            {o.organization_name}
          </div>
          <div style={{ color: 'var(--byk-sub)' }} translate="no">
            {[countries.find(c => c.code === o.country_code)?.name, o.city].filter(Boolean).join(' · ')}
          </div>
          {o.tax_id && (
            <div style={{ color: 'var(--byk-sub)' }}>
              <span>Tax ID</span> <span translate="no">{o.tax_id}</span>
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}
