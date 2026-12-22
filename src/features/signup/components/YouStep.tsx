'use client'
// First step of the registration form: the person, their phone and the function they ask for.
import { FUNCTIONS, type PersonForm } from '../lib/rules'
import type { FormCountry } from '../lib/phone'
import { fieldStyle, Labelled, labelStyle } from './AuthShell'
import PhoneField from './PhoneField'

export default function YouStep({
  countries,
  f,
  onChange,
}: {
  countries: FormCountry[]
  f: PersonForm
  onChange: (f: PersonForm) => void
}) {
  return (
    <>
      <Labelled label="Full name" required>
        <input
          style={fieldStyle}
          autoComplete="name"
          maxLength={120}
          value={f.full_name}
          onChange={e => onChange({ ...f, full_name: e.target.value })}
        />
      </Labelled>
      <PhoneField
        countries={countries}
        country={f.phone_country}
        phone={f.phone}
        onCountry={phone_country => onChange({ ...f, phone_country })}
        onPhone={phone => onChange({ ...f, phone })}
      />
      <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
        <legend style={{ ...labelStyle, padding: 0 }}>
          <span>Your function</span>
          <span style={{ color: '#FB7185', marginInlineStart: 4 }}>*</span>
        </legend>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {FUNCTIONS.map(([code, name, about]) => (
            <label
              key={code}
              style={{
                display: 'flex',
                gap: 12,
                border: `1px solid ${f.requested_role === code ? '#38BDF8' : 'var(--byk-border)'}`,
                borderRadius: 6,
                padding: '10px 14px',
                fontSize: 14,
                color: 'var(--byk-text)',
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name="function"
                checked={f.requested_role === code}
                onChange={() => onChange({ ...f, requested_role: code })}
              />
              <span>
                <span style={{ display: 'block' }}>{name}</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--byk-sub)', marginTop: 2 }}>{about}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  )
}
