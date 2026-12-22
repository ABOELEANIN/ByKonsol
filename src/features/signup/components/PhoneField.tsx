'use client'
// Phone number with the dial prefix of a country in front. Countries, prefixes and number formats come from Master Data.
import { useId } from 'react'
import { callingCode, type FormCountry } from '../lib/phone'
import { fieldStyle, labelStyle } from './AuthShell'

export default function PhoneField({
  countries,
  country,
  phone,
  onCountry,
  onPhone,
}: {
  countries: FormCountry[]
  country: string
  phone: string
  onCountry: (code: string) => void
  onPhone: (v: string) => void
}) {
  const id = useId()
  const c = countries.find(x => x.code === country)
  const cc = callingCode(c)
  return (
    <div>
      <label htmlFor={id} style={labelStyle}>
        <span>Phone</span>
        <span style={{ color: '#FB7185', marginInlineStart: 4 }}>*</span>
      </label>
      <div dir="ltr" style={{ display: 'flex', gap: 8 }}>
        {/* The list lies over a short label, so that the closed box shows only the flag and the prefix */}
        <div
          className="byk-dial"
          style={{
            ...fieldStyle,
            position: 'relative',
            width: 'auto',
            minWidth: 104,
            flexShrink: 0,
            padding: '10px 12px',
          }}
        >
          <span aria-hidden translate="no" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {c?.flag && <img src={c.flag} alt="" width={18} height={18} style={{ borderRadius: 3 }} />}
            <span style={{ flex: 1 }}>{cc || '+'}</span>
            <span style={{ fontSize: 10, color: 'var(--byk-sub)' }}>▼</span>
          </span>
          <select
            aria-label="Dial prefix"
            translate="no"
            value={country}
            onChange={e => onCountry(e.target.value)}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              opacity: 0,
              cursor: 'pointer',
              fontSize: 16,
              color: 'var(--byk-text)',
              background: 'var(--byk-surface)',
            }}
          >
            <option value="" />
            {countries
              .filter(x => x.dial)
              .map(x => (
                <option key={x.code} value={x.code}>
                  {x.name} ({x.dial})
                </option>
              ))}
          </select>
        </div>
        <input
          id={id}
          style={{ ...fieldStyle, flex: 1, minWidth: 0 }}
          type="tel"
          autoComplete="tel-national"
          maxLength={40}
          placeholder={c?.phone_format || ''}
          value={phone}
          onChange={e => onPhone(e.target.value)}
        />
      </div>
      {c?.phone_format && (
        <span style={{ display: 'block', fontSize: 12, color: 'var(--byk-dim2)', marginTop: 6 }}>
          <span>Mobile number, for example</span>{' '}
          <span dir="ltr" translate="no" style={{ display: 'inline-block' }}>
            {cc} {c.phone_format}
          </span>
        </span>
      )}
    </div>
  )
}
