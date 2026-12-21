'use client'
// Content of the sign-in page (/login). The Portal Super Admin edits it in the website editor
// (Website > Sign-in page); it is stored in site_content under the key 'login'.
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'

export interface LoginContent {
  v: 1
  /** Picture above the name: an image data URL. Empty = the ByK mark */
  logo: string
  brand: string
  tagline: string
  /** Optional message under the name, for example a notice to users. Empty = none */
  note: string
  userLabel: string
  userPlaceholder: string
  passLabel: string
  signIn: string
  footer: string
  /** Background picture behind the sign-in box: an image data URL. Empty = plain background */
  image: string
  /** How much the background picture is darkened, 0 to 90 (percent) */
  dim: number
}

export const DEFAULT_LOGIN: LoginContent = {
  v: 1,
  logo: '',
  brand: 'ByKONSOL',
  tagline: 'LOGISTICS ORCHESTRATION',
  note: '',
  userLabel: 'USERNAME OR EMAIL',
  userPlaceholder: 'Karim.Ahmed or you@company.com',
  passLabel: 'PASSWORD',
  signIn: 'SIGN IN',
  footer: 'BYKONSOL · LOGISTICS ORCHESTRATION',
  image: '',
  dim: 55,
}

const str = (v: any, d: string) => (typeof v === 'string' ? v : d)
const img = (v: any) => (typeof v === 'string' && /^data:image\//.test(v) ? v : '')

export function normalizeLogin(raw: any): LoginContent {
  const r = raw && typeof raw === 'object' ? raw : {}
  const d = DEFAULT_LOGIN
  const dim = Number(r.dim)
  return {
    v: 1,
    logo: img(r.logo),
    brand: str(r.brand, d.brand),
    tagline: str(r.tagline, d.tagline),
    note: str(r.note, d.note),
    userLabel: str(r.userLabel, d.userLabel) || d.userLabel,
    userPlaceholder: str(r.userPlaceholder, d.userPlaceholder),
    passLabel: str(r.passLabel, d.passLabel) || d.passLabel,
    signIn: str(r.signIn, d.signIn) || d.signIn,
    footer: str(r.footer, d.footer),
    image: img(r.image),
    dim: Number.isFinite(dim) ? Math.min(90, Math.max(0, Math.round(dim))) : d.dim,
  }
}

/** CSS background for the sign-in page: the picture (darkened) over the page colour, or just the colour */
export function loginBackground(c: LoginContent): string {
  if (!c.image) return 'var(--byk-bg)'
  const a = (c.dim / 100).toFixed(2)
  return `linear-gradient(rgba(6,8,13,${a}), rgba(6,8,13,${a})), url("${c.image}") center / cover no-repeat, var(--byk-bg)`
}

const CACHE = 'byk-login-content'

/** Reads the published sign-in page content. ready turns true once the texts are known, so old words never flash. */
export function useLoginContent(): { c: LoginContent; ready: boolean } {
  const [state, setState] = useState<{ c: LoginContent; ready: boolean }>({ c: DEFAULT_LOGIN, ready: false })
  useEffect(() => {
    let done = false
    try {
      const raw = localStorage.getItem(CACHE)
      if (raw) setState({ c: normalizeLogin(JSON.parse(raw)), ready: true })
    } catch {}
    const t = window.setTimeout(() => {
      if (!done) setState(s => ({ ...s, ready: true }))
    }, 1500)
    createClient()
      .from('site_content')
      .select('content')
      .eq('key', 'login')
      .maybeSingle()
      .then(
        ({ data, error }: any) => {
          done = true
          window.clearTimeout(t)
          if (error) {
            setState(s => ({ ...s, ready: true }))
            return
          }
          const c = normalizeLogin(data?.content ?? null)
          setState({ c, ready: true })
          try {
            if (data?.content) localStorage.setItem(CACHE, JSON.stringify(c))
            else localStorage.removeItem(CACHE)
          } catch {}
        },
        () => {
          done = true
          window.clearTimeout(t)
          setState(s => ({ ...s, ready: true }))
        },
      )
    return () => {
      done = true
      window.clearTimeout(t)
    }
  }, [])
  return state
}
