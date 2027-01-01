'use client'
// Signing in: with a password, with Google or LinkedIn, or on the page of the organization (SSO).
import { useEffect, useState, type FormEvent } from 'react'
import { useRouter } from '@/shared/lib/nav'
import { endActing, fullNameById } from '@/infra/session/auth'
import { signOutScope } from '@/infra/session/demo'
import { loginToEmail } from '@/infra/session/login'
import { takeLoginNote } from '@/infra/session/loginNote'
import { openStart } from '@/infra/session/openStart'
import { createClient } from '@/infra/supabase/client'
import { PROVIDERS, SSO_EMAIL, shownLogin, socialProblem, ssoDomain, ssoProblem, type Provider } from './loginRules'

export function useLogin() {
  const [supabase] = useState(createClient)
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  // Already signed in? Offer to continue, or to sign out and use another account.
  const [current, setCurrent] = useState<{ name: string; login: string } | null>(null)
  const [switching, setSwitching] = useState(false)
  const [ssoOpen, setSsoOpen] = useState(false)
  const [ssoEmail, setSsoEmail] = useState('')
  const [ssoBusy, setSsoBusy] = useState(false)
  const [socialBusy, setSocialBusy] = useState<Provider | ''>('')

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      const u = data.user
      if (!u) return
      const login = shownLogin(u.email || '')
      const { data: row } = await fullNameById(supabase, u.id)
      setCurrent({ name: row?.full_name || login, login })
    })
  }, [supabase])
  // Sent here with a message, for example why the session ended or why Google did not work? Show it.
  useEffect(() => {
    const note = takeLoginNote()
    if (note) setError(note)
    try {
      sessionStorage.removeItem('byk_role_tab') // the next person chooses a role anew (DirectorHome)
    } catch {}
  }, [])

  async function signIn(e: FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const { data, error } = await supabase.auth.signInWithPassword({ email: loginToEmail(email), password })
    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }
    await endActing(supabase, data.user)
    await openStart(supabase, router, !!data.user?.factors?.some(f => f.status === 'verified'))
  }

  async function social(provider: Provider) {
    setSocialBusy(provider)
    setError('')
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        ...(provider === 'google' ? { queryParams: { prompt: 'select_account' } } : {}),
      },
    })
    if (error) {
      setError(socialProblem(PROVIDERS[provider], error.message))
      setSocialBusy('')
    }
  }

  async function organizationSso(e: FormEvent) {
    e.preventDefault()
    setError('')
    const domain = ssoDomain(ssoEmail)
    if (!domain) return setError(SSO_EMAIL)
    setSsoBusy(true)
    const { data, error } = await supabase.auth.signInWithSSO({
      domain,
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    })
    if (error || !data?.url) {
      setSsoBusy(false)
      setError(ssoProblem(domain, error?.message))
      return
    }
    window.location.href = data.url
  }
  const closeSso = () => {
    setSsoOpen(false)
    setError('')
  }

  async function useAnotherAccount() {
    setSwitching(true)
    try {
      const { data } = await supabase.auth.getUser()
      await endActing(supabase, data.user)
      await supabase.auth.signOut({ scope: signOutScope(data.user) })
    } catch {}
    setCurrent(null)
    setSwitching(false)
    setEmail('')
    setPassword('')
    router.refresh()
  }

  return {
    email,
    setEmail,
    password,
    setPassword,
    error,
    loading,
    current,
    switching,
    ssoOpen,
    setSsoOpen,
    closeSso,
    ssoEmail,
    setSsoEmail,
    ssoBusy,
    socialBusy,
    signIn,
    social,
    organizationSso,
    useAnotherAccount,
    goOn: () => openStart(supabase, router),
  }
}
export type Login = ReturnType<typeof useLogin>
