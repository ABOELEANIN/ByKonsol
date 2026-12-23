'use client'
// Onboarding of a person who signed in but has no organization yet: You, Organization, Modules required, Review.
// Each step is kept in public.organization_signups, so they can stop and come back.
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useLocale } from '@/infra/i18n/client'
import { recordOf } from '@/shared/lib/answers'
import { signupMe, signupSave, type SignupMe } from '../data/signup'
import AuthShell, { Notice, plainBtn, primaryBtn } from './AuthShell'
import { EMPTY_ORG, FUNCTIONS, stepProblem, type OrgForm, type PersonForm } from '../lib/rules'
import { phoneLocal, type FormCountry } from '../lib/phone'
import OrganizationsStep, { ReviewOrganizations } from './OrganizationsStep'
import ModulesStep from './ModulesStep'
import YouStep from './YouStep'
import { post, type PostAnswer } from '../lib/post'

const STEPS = ['You', 'Organization', 'Modules required', 'Review']
const NOBODY: PersonForm = { full_name: '', phone: '', phone_country: '', requested_role: '' }
const ORG_KEYS = Object.keys(EMPTY_ORG) as (keyof OrgForm)[]
const orgOf = (m: Partial<Record<keyof OrgForm, string | null>>) =>
  ORG_KEYS.reduce<OrgForm>((o, k) => ({ ...o, [k]: m[k] || '' }), EMPTY_ORG)

/** The country in the browser's language setting (ar-EG), as the first dial prefix */
function browserCountry(countries: FormCountry[]) {
  const code = navigator.languages.map(l => l.split('-').pop() || '').find(r => countries.some(c => c.code === r))
  return code || ''
}

export default function OnboardingClient({ countries }: { countries: FormCountry[] }) {
  const locale = useLocale()
  const [supabase] = useState(() => createClient())
  const [me, setMe] = useState<SignupMe | null>(null)
  const [f, setF] = useState<PersonForm>(NOBODY)
  const [orgs, setOrgs] = useState<OrgForm[]>([EMPTY_ORG])
  const [modules, setModules] = useState<string[]>([])
  const [agree, setAgree] = useState(false)
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [errOrg, setErrOrg] = useState<number | undefined>()
  /** Organizations with an odd tax ID, shown once; the next Continue accepts them */
  const [odd, setOdd] = useState<number[]>([])

  const load = useCallback(async () => {
    const { data, error } = await signupMe(supabase)
    const m = recordOf<SignupMe>(data)
    if (error || !m) {
      setErr('Something went wrong. Please try again')
      return
    }
    setMe(m)
    const dial = m.phone_country || browserCountry(countries)
    setF({
      full_name: m.full_name || '',
      phone_country: dial,
      phone: phoneLocal(
        countries.find(c => c.code === m.phone_country),
        m.phone || '',
      ),
      requested_role: m.requested_role || '',
    })
    setOrgs([orgOf(m), ...(m.extra_orgs || []).map(orgOf)])
    setModules(m.modules || [])
  }, [supabase, countries])
  useEffect(() => {
    load()
  }, [load])

  const director = f.requested_role === 'LD'
  /** A Logistics Manager registers one organization; what else was typed stays until the form is sent */
  const listed = director ? orgs : orgs.slice(0, 1)

  const changeOrgs = (change: (all: OrgForm[]) => OrgForm[]) => {
    setOrgs(change)
    setOdd([])
  }

  async function next() {
    setErr('')
    const problem = stepProblem(step, f, listed, countries)
    setErrOrg(problem?.org)
    if (problem) {
      setErr(problem.text)
      return
    }
    // The first organization is most often in the country of the phone number
    if (step === 0 && !orgs[0].country_code)
      setOrgs(([first, ...rest]) => [{ ...first, country_code: f.phone_country }, ...rest])
    setBusy(true)
    const { data, error } = await signupSave(supabase, {
      ...f,
      ...listed[0],
      extra_orgs: listed.slice(1).map(o => ({ ...o })),
      modules,
      language: locale,
    })
    setBusy(false)
    const saved = recordOf<SignupMe>(data)
    if (error || !saved) {
      setErr(error?.message || 'Something went wrong. Please try again')
      return
    }
    setMe(saved)
    if (step === 1) {
      const problems = saved.tax_problems || []
      const missing = problems.indexOf('MISSING')
      if (missing >= 0) {
        setErr('Enter the organization Tax ID')
        setErrOrg(missing)
        return
      }
      const strange = problems.flatMap((p, i) => (p === 'FORMAT' ? [i] : []))
      if (strange.some(i => !odd.includes(i))) {
        setOdd(strange)
        return
      }
    }
    setStep(s => s + 1)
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

  const review: [string, string, boolean?][] = [
    ['Full name', f.full_name],
    ['Email', me.email || ''],
    ['Phone', me.phone || ''],
    ['Your function', FUNCTIONS.find(([c]) => c === f.requested_role)?.[1] || '', true],
  ]

  return (
    <AuthShell title="Register your organization" width={880}>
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
        {step === 0 && <YouStep countries={countries} f={f} onChange={setF} />}
        {step === 1 && (
          <OrganizationsStep countries={countries} orgs={listed} director={director} odd={odd} onChange={changeOrgs} />
        )}
        {step === 2 && <ModulesStep chosen={modules} onChange={setModules} />}
        {step === 3 && (
          <>
            <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '10px 18px', fontSize: 14 }}>
              {review
                .filter(([, v]) => v)
                .map(([k, v, text]) => (
                  <div key={k} style={{ display: 'contents' }}>
                    <dt style={{ color: 'var(--byk-sub)' }}>{k}</dt>
                    <dd
                      translate={text ? undefined : 'no'}
                      style={{ margin: 0, color: 'var(--byk-text)', overflowWrap: 'anywhere' }}
                    >
                      {v}
                    </dd>
                  </div>
                ))}
            </dl>
            <ReviewOrganizations countries={countries} orgs={listed} />
            <Notice tone="info">
              {director && listed.length > 1
                ? 'Your first organization opens right away and you can look around. The others open when ByKonsol makes you Logistics Director.'
                : 'Your organization opens right away and you can look around. ByKonsol then makes you its Logistics Manager or Logistics Director.'}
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
        {err && (
          <Notice tone="bad">
            <span>{err}</span>
            {errOrg !== undefined && listed.length > 1 && (
              <span translate="no"> ({listed[errOrg]?.organization_name || errOrg + 1})</span>
            )}
          </Notice>
        )}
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
