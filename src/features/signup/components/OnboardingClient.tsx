'use client'
// Onboarding of a person who signed in but has no company yet: You, Company, Your work, Review.
// Each step is kept in public.organization_signups, so they can stop and come back.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useLocale } from '@/infra/i18n/client'
import { signupMe, signupSave, type SignupMe } from '../data/signup'
import AuthShell, { fieldStyle, Labelled, Notice, plainBtn, primaryBtn } from './AuthShell'
import { stepProblem, WORK } from '../lib/rules'
import { post, type PostAnswer } from '../lib/post'

const STEPS = ['You', 'Organization', 'Your work', 'Review']
const EMPTY = {
  full_name: '',
  phone: '',
  job_title: '',
  company_name: '',
  company_name_local: '',
  country_code: '',
  tax_id: '',
  city: '',
  address: '',
  website: '',
}
type Form = typeof EMPTY
const KEYS = Object.keys(EMPTY) as (keyof Form)[]

export default function OnboardingClient({ countries }: { countries: string[] }) {
  const locale = useLocale()
  const [supabase] = useState(() => createClient())
  const [me, setMe] = useState<SignupMe | null>(null)
  const [f, setF] = useState<Form>(EMPTY)
  const [work, setWork] = useState<string[]>([])
  const [agree, setAgree] = useState(false)
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await signupMe(supabase)
    if (error) {
      setErr('Something went wrong. Please try again')
      return
    }
    const m = data as unknown as SignupMe
    setMe(m)
    setF(Object.fromEntries(KEYS.map(k => [k, m[k] || ''])) as Form)
    setWork(m.modules || [])
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  const countryOptions = useMemo(() => {
    const names = new Intl.DisplayNames([locale], { type: 'region', fallback: 'code' })
    return countries
      .map(c => ({ c, n: /^[A-Z]{2}$/.test(c) ? names.of(c) || c : c }))
      .sort((a, b) => a.n.localeCompare(b.n, locale))
  }, [countries, locale])

  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }))

  async function next() {
    setErr('')
    const problem = stepProblem(step, f)
    if (problem) {
      setErr(problem)
      return
    }
    setBusy(true)
    const { error } = await signupSave(supabase, { ...f, modules: work, language: locale })
    setBusy(false)
    if (error) setErr(error.message)
    else setStep(s => s + 1)
  }

  async function finish() {
    setErr('')
    if (!agree) {
      setErr('Please confirm that you may register this organization')
      return
    }
    setBusy(true)
    const r = (await post('/api/account/registration')) as PostAnswer & { me?: SignupMe | null }
    if (!r.ok) {
      setBusy(false)
      setErr(r.error || 'Something went wrong. Please try again')
      return
    }
    if (r.me?.state === 'member') {
      window.location.href = '/home'
      return
    }
    setBusy(false)
    setMe(r.me ?? null)
  }

  async function haveAccount() {
    setErr('')
    setBusy(true)
    const r = await post('/api/account/not-mine')
    if (r.ok) {
      window.location.href = '/login'
      return
    }
    setBusy(false)
    setErr(r.error || 'Something went wrong. Please try again')
  }

  const signOut = (
    <form action="/auth/signout" method="post" style={{ marginTop: 18 }}>
      <button style={plainBtn}>Sign out</button>
    </form>
  )

  if (!me)
    return (
      <AuthShell title="Register your organization">
        {err ? <Notice tone="bad">{err}</Notice> : null}
        {err ? signOut : null}
      </AuthShell>
    )

  if (me.state === 'member' || me.state === 'active' || me.state === 'done')
    return (
      <AuthShell title="Your account is ready">
        <button type="button" style={primaryBtn} onClick={() => (window.location.href = '/home')}>
          Open ByKonsol
        </button>
        {signOut}
      </AuthShell>
    )

  if (me.state === 'held')
    return (
      <AuthShell title="We are checking your registration">
        <Notice tone="info">
          ByKonsol checks a few details of your organization before opening it. We will email you as soon as it is
          ready.
        </Notice>
        {signOut}
      </AuthShell>
    )

  if (me.state === 'rejected')
    return (
      <AuthShell title="Your registration was not accepted">
        {me.reason && (
          <Notice tone="info">
            <span translate="no">{me.reason}</span>
          </Notice>
        )}
        {signOut}
      </AuthShell>
    )

  const chosen = countryOptions.find(c => c.c === f.country_code)?.n || ''
  const review: [string, string][] = [
    ['Full name', f.full_name],
    ['Email', me.email || ''],
    ['Phone', f.phone],
    ['Organization name', f.company_name],
    ['Country', chosen],
    ['Tax ID', f.tax_id],
    ['City', f.city],
  ]

  return (
    <AuthShell title="Register your organization" width={560}>
      <ol style={{ display: 'flex', gap: 8, listStyle: 'none', margin: '0 0 22px', padding: 0 }}>
        {STEPS.map((s, i) => (
          <li
            key={s}
            aria-current={i === step ? 'step' : undefined}
            style={{
              flex: 1,
              minWidth: 0,
              borderTop: `3px solid ${i <= step ? '#38BDF8' : 'var(--byk-border)'}`,
              paddingTop: 8,
              fontSize: 13,
              fontWeight: i === step ? 600 : 400,
              color: i === step ? 'var(--byk-text)' : 'var(--byk-sub)',
            }}
          >
            {s}
          </li>
        ))}
      </ol>

      {me.state === 'info' && me.reason && step === 0 && (
        <div style={{ marginBottom: 16 }}>
          <Notice tone="info">
            <div style={{ fontWeight: 600 }}>ByKonsol needs a little more information</div>
            <div translate="no">{me.reason}</div>
          </Notice>
        </div>
      )}

      <form
        onSubmit={e => {
          e.preventDefault()
          if (step < 3) next()
          else finish()
        }}
        style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        {step === 0 && (
          <>
            <Labelled label="Full name" required>
              <input
                style={fieldStyle}
                autoComplete="name"
                maxLength={120}
                value={f.full_name}
                onChange={set('full_name')}
              />
            </Labelled>
            <Labelled label="Phone">
              <input
                style={fieldStyle}
                type="tel"
                autoComplete="tel"
                dir="ltr"
                maxLength={40}
                value={f.phone}
                onChange={set('phone')}
              />
            </Labelled>
            <Labelled label="Job title">
              <input
                style={fieldStyle}
                autoComplete="organization-title"
                maxLength={120}
                value={f.job_title}
                onChange={set('job_title')}
              />
            </Labelled>
          </>
        )}
        {step === 1 && (
          <>
            <Labelled label="Organization name" required hint="The legal name, in English letters">
              <input
                style={fieldStyle}
                autoComplete="organization"
                maxLength={200}
                value={f.company_name}
                onChange={set('company_name')}
              />
            </Labelled>
            <Labelled label="Organization name in your language">
              <input
                style={fieldStyle}
                maxLength={200}
                value={f.company_name_local}
                onChange={set('company_name_local')}
              />
            </Labelled>
            <Labelled label="Country" required>
              <select style={fieldStyle} translate="no" value={f.country_code} onChange={set('country_code')}>
                <option value="" />
                {countryOptions.map(o => (
                  <option key={o.c} value={o.c}>
                    {o.n}
                  </option>
                ))}
              </select>
            </Labelled>
            <Labelled label="Tax ID" required hint="The number on the organization's tax card">
              <input style={fieldStyle} dir="ltr" maxLength={40} value={f.tax_id} onChange={set('tax_id')} />
            </Labelled>
            <Labelled label="City">
              <input style={fieldStyle} maxLength={120} value={f.city} onChange={set('city')} />
            </Labelled>
            <Labelled label="Address">
              <input
                style={fieldStyle}
                autoComplete="street-address"
                maxLength={300}
                value={f.address}
                onChange={set('address')}
              />
            </Labelled>
            <Labelled label="Website">
              <input style={fieldStyle} dir="ltr" maxLength={200} value={f.website} onChange={set('website')} />
            </Labelled>
          </>
        )}
        {step === 2 && (
          <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
            <legend style={{ fontSize: 14, color: 'var(--byk-sub)', marginBottom: 12, padding: 0 }}>
              What does your organization work with? Choose all that apply.
            </legend>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
              {WORK.map(([c, n]) => (
                <label
                  key={c}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    minHeight: 44,
                    boxSizing: 'border-box',
                    border: `1px solid ${work.includes(c) ? '#38BDF8' : 'var(--byk-border)'}`,
                    borderRadius: 6,
                    padding: '8px 12px',
                    fontSize: 14,
                    color: 'var(--byk-text)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={work.includes(c)}
                    onChange={() => setWork(w => (w.includes(c) ? w.filter(x => x !== c) : [...w, c]))}
                  />
                  <span>{n}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {step === 3 && (
          <>
            <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '10px 18px', fontSize: 14 }}>
              {review
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} style={{ display: 'contents' }}>
                    <dt style={{ color: 'var(--byk-sub)' }}>{k}</dt>
                    <dd translate="no" style={{ margin: 0, color: 'var(--byk-text)', overflowWrap: 'anywhere' }}>
                      {v}
                    </dd>
                  </div>
                ))}
            </dl>
            <Notice tone="info">
              Your organization opens right away and you can look around. ByKonsol then makes you its Logistics Manager
              or Logistics Director.
            </Notice>
            <label style={{ display: 'flex', gap: 10, fontSize: 14, lineHeight: 1.5, color: 'var(--byk-text)' }}>
              <input
                type="checkbox"
                checked={agree}
                onChange={e => setAgree(e.target.checked)}
                style={{ marginTop: 4, flexShrink: 0 }}
              />
              <span>I may register this organization, and ByKonsol may store these details to run the account.</span>
            </label>
          </>
        )}
        {err && <Notice tone="bad">{err}</Notice>}
        <div style={{ display: 'flex', gap: 10 }}>
          {step > 0 && (
            <button
              type="button"
              disabled={busy}
              style={{ ...plainBtn, flex: 1 }}
              onClick={() => {
                setErr('')
                setStep(s => s - 1)
              }}
            >
              Back
            </button>
          )}
          <button type="submit" disabled={busy} style={{ ...primaryBtn, flex: 2, opacity: busy ? 0.6 : 1 }}>
            {step < 3 ? 'Continue' : 'Create my organization'}
          </button>
        </div>
      </form>

      {step === 0 && me.state !== 'info' && (
        <div style={{ marginTop: 24, paddingTop: 18, borderTop: '1px solid var(--byk-border)' }}>
          <p style={{ margin: '0 0 12px', fontSize: 14, lineHeight: 1.5, color: 'var(--byk-sub)' }}>
            Does your organization already use ByKonsol? Sign in with your username, then link Google or LinkedIn from
            the bottom of the menu.
          </p>
          <button type="button" disabled={busy} style={plainBtn} onClick={haveAccount}>
            I already have a ByKonsol account
          </button>
        </div>
      )}
      {signOut}
    </AuthShell>
  )
}
