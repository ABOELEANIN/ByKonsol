'use client'
// Onboarding of a person who signed in but has no organization yet: You, Organization, Modules required, Review.
// Each step is kept in public.organization_signups, so they can stop and come back.
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useLocale } from '@/infra/i18n/client'
import { recordOf } from '@/shared/lib/answers'
import { moduleLevels, signupMe, signupSave, type SignupMe } from '../data/signup'
import AuthShell, { Notice, plainBtn, primaryBtn } from './AuthShell'
import { EMPTY_ORG, FUNCTIONS, proposedOf, stepProblem, type Levels, type OrgForm, type PersonForm } from '../lib/rules'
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

const FAILED = 'Something went wrong. Please try again'

const personOf = (m: SignupMe, countries: FormCountry[]): PersonForm => {
  const country = countries.find(c => c.code === m.phone_country)
  return {
    full_name: m.full_name || '',
    phone_country: m.phone_country || browserCountry(countries),
    phone: phoneLocal(country, m.phone || ''),
    requested_role: m.requested_role || '',
  }
}

/** What the tax IDs of the organizations, as they were stored, still need */
function taxCheck(saved: SignupMe, odd: number[]) {
  const problems = saved.tax_problems || []
  const missing = problems.indexOf('MISSING')
  const strange = problems.flatMap((p, i) => (p === 'FORMAT' ? [i] : []))
  return { missing: missing < 0 ? undefined : missing, strange: strange.some(i => !odd.includes(i)) ? strange : null }
}

/** Everything a person fills in, step by step, and what is stored of it */
function useOnboarding(countries: FormCountry[]) {
  const locale = useLocale()
  const [supabase] = useState(() => createClient())
  const [me, setMe] = useState<SignupMe | null>(null)
  const [f, setF] = useState<PersonForm>(NOBODY)
  const [orgs, setOrgs] = useState<OrgForm[]>([EMPTY_ORG])
  const [modules, setModules] = useState<string[]>([])
  const [levels, setLevels] = useState<Levels>({})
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
    if (error || !m) return setErr(FAILED)
    setMe(m)
    setF(personOf(m, countries))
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

  const fail = (text: string, org?: number) => {
    setErr(text)
    setErrOrg(org)
  }
  /** Stores what was typed so far; the answer says what the database makes of it */
  async function store() {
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
    if (!error && saved) return saved
    setErr(error?.message || FAILED)
    return null
  }

  /** How well the modules fit the first organization. The ones that belong to it are proposed, once for each kind of company. */
  async function propose({ operating_regime, org_type }: OrgForm) {
    const { data } = await moduleLevels(supabase, { p_regime: operating_regime, p_type: org_type })
    const said = recordOf<Levels>(data) ?? {}
    if (JSON.stringify(said) === JSON.stringify(levels)) return
    setLevels(said)
    // what a person chose stays: an earlier visit, or another kind of company before
    setModules(now => (now.length ? now : proposedOf(said)))
  }

  async function next() {
    const problem = stepProblem(step, f, listed, countries)
    fail(problem?.text ?? '', problem?.org)
    if (problem) return
    // The first organization is most often in the country of the phone number
    if (step === 0)
      setOrgs(([first, ...rest]) => [{ ...first, country_code: first.country_code || f.phone_country }, ...rest])
    const saved = await store()
    if (!saved) return
    setMe(saved)
    if (step === 1) {
      const { missing, strange } = taxCheck(saved, odd)
      if (missing !== undefined) return fail('Enter the organization Tax ID', missing)
      if (strange) return setOdd(strange)
      await propose(listed[0])
    }
    setStep(s => s + 1)
  }
  const back = () => {
    setErr('')
    setStep(s => s - 1)
  }

  async function finish() {
    setErr('')
    if (!agree) return setErr('Please confirm that you may register this organization')
    setBusy(true)
    const r = (await post('/api/account/registration')) as PostAnswer & { me?: SignupMe | null }
    if (!r.ok) {
      setBusy(false)
      setErr(r.error || FAILED)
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
    setErr(r.error || FAILED)
  }

  return {
    ...{ me, f, setF, listed, director, odd, changeOrgs, modules, setModules, levels, agree, setAgree },
    ...{ step, next, back, finish, haveAccount, busy, err, errOrg },
  }
}
type Onboarding = ReturnType<typeof useOnboarding>

const SignOut = () => (
  <form action="/auth/signout" method="post" style={{ marginTop: 18 }}>
    <button style={plainBtn}>Sign out</button>
  </form>
)

const Ready = () => (
  <AuthShell title="Your account is ready">
    <button type="button" style={primaryBtn} onClick={() => (window.location.href = '/home')}>
      Open MyLogistics
    </button>
    <SignOut />
  </AuthShell>
)
const Held = () => (
  <AuthShell title="We are checking your registration">
    <Notice tone="info">
      ByKONSOL checks a few details of your organization before opening it. We will email you as soon as it is ready.
    </Notice>
    <SignOut />
  </AuthShell>
)
const Rejected = ({ reason }: { reason?: string | null }) => (
  <AuthShell title="Your registration was not accepted">
    {reason && (
      <Notice tone="info">
        <span translate="no">{reason}</span>
      </Notice>
    )}
    <SignOut />
  </AuthShell>
)
/** The states in which there is nothing to fill in */
const SETTLED: Record<string, typeof Rejected> = {
  ...{ member: Ready, active: Ready, done: Ready },
  ...{ held: Held, rejected: Rejected },
}

const Steps = ({ step }: { step: number }) => (
  <ol style={{ display: 'flex', gap: 8, listStyle: 'none', margin: '0 0 22px', padding: 0 }}>
    {STEPS.map((s, i) => (
      <li
        key={s}
        aria-current={i === step ? 'step' : undefined}
        style={{
          flex: 1,
          minWidth: 0,
          borderTop: `3px solid ${i <= step ? '#129AF1' : 'var(--byk-border)'}`,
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
)

function Review({ o, me, countries }: { o: Onboarding; me: SignupMe; countries: FormCountry[] }) {
  const { f, listed, director, agree, setAgree } = o
  const review: [string, string, boolean?][] = [
    ['Full name', f.full_name],
    ['Email', me.email || ''],
    ['Phone', me.phone || ''],
    ['Your function', FUNCTIONS.find(([c]) => c === f.requested_role)?.[1] || '', true],
  ]

  return (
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
          ? 'Your first organization opens right away and you can look around. The others open when ByKONSOL makes you Logistics Director.'
          : 'Your organization opens right away and you can look around. ByKONSOL then makes you its Logistics Manager or Logistics Director.'}
      </Notice>
      <label style={{ display: 'flex', gap: 10, fontSize: 14, lineHeight: 1.5, color: 'var(--byk-text)' }}>
        <input
          type="checkbox"
          checked={agree}
          onChange={e => setAgree(e.target.checked)}
          style={{ marginTop: 4, flexShrink: 0 }}
        />
        <span>I may register this organization, and ByKONSOL may store these details to run the account.</span>
      </label>
    </>
  )
}

/** The fields of the step that is open */
function Fields({ o, me, countries }: { o: Onboarding; me: SignupMe; countries: FormCountry[] }) {
  if (o.step === 0) return <YouStep countries={countries} f={o.f} onChange={o.setF} />
  if (o.step === 1)
    return (
      <OrganizationsStep
        countries={countries}
        orgs={o.listed}
        director={o.director}
        odd={o.odd}
        onChange={o.changeOrgs}
      />
    )
  if (o.step === 2) return <ModulesStep chosen={o.modules} levels={o.levels} onChange={o.setModules} />
  return <Review o={o} me={me} countries={countries} />
}

/** What is wrong, and in which organization when there are several */
const Problem = ({ err, errOrg, listed }: Onboarding) => (
  <Notice tone="bad">
    <span>{err}</span>
    {errOrg !== undefined && listed.length > 1 && (
      <span translate="no"> ({listed[errOrg]?.organization_name || errOrg + 1})</span>
    )}
  </Notice>
)

const Buttons = ({ step, busy, back }: Onboarding) => (
  <div style={{ display: 'flex', gap: 10 }}>
    {step > 0 && (
      <button type="button" disabled={busy} style={{ ...plainBtn, flex: 1 }} onClick={back}>
        Back
      </button>
    )}
    <button type="submit" disabled={busy} style={{ ...primaryBtn, flex: 2, opacity: busy ? 0.6 : 1 }}>
      {step < 3 ? 'Continue' : 'Create my organization'}
    </button>
  </div>
)

const HaveAccount = ({ busy, haveAccount }: Onboarding) => (
  <div style={{ marginTop: 24, paddingTop: 18, borderTop: '1px solid var(--byk-border)' }}>
    <p style={{ margin: '0 0 12px', fontSize: 14, lineHeight: 1.5, color: 'var(--byk-sub)' }}>
      Does your organization already use MyLogistics? Sign in with your username, then link Google or LinkedIn from the
      bottom of the menu.
    </p>
    <button type="button" disabled={busy} style={plainBtn} onClick={haveAccount}>
      I already have a MyLogistics account
    </button>
  </div>
)

const MoreNeeded = ({ reason }: { reason: string }) => (
  <div style={{ marginBottom: 16 }}>
    <Notice tone="info">
      <div style={{ fontWeight: 600 }}>ByKONSOL needs a little more information</div>
      <div translate="no">{reason}</div>
    </Notice>
  </div>
)

const Form = ({ o, me, countries }: { o: Onboarding; me: SignupMe; countries: FormCountry[] }) => (
  <form
    onSubmit={e => {
      e.preventDefault()
      if (o.step < 3) o.next()
      else o.finish()
    }}
    style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
  >
    <Fields o={o} me={me} countries={countries} />
    {o.err && <Problem {...o} />}
    <Buttons {...o} />
  </form>
)

export default function OnboardingClient({ countries }: { countries: FormCountry[] }) {
  const o = useOnboarding(countries)
  const { me, step, err } = o
  if (!me)
    return (
      <AuthShell title="Register your organization">
        {err && <Notice tone="bad">{err}</Notice>}
        {err && <SignOut />}
      </AuthShell>
    )
  const Settled = SETTLED[me.state]
  if (Settled) return <Settled reason={me.reason} />

  const first = step === 0
  const askedMore = me.state === 'info'
  return (
    <AuthShell title="Register your organization" width={880}>
      <Steps step={step} />
      {first && askedMore && me.reason && <MoreNeeded reason={me.reason} />}
      <Form o={o} me={me} countries={countries} />
      {first && !askedMore && <HaveAccount {...o} />}
      <SignOut />
    </AuthShell>
  )
}
