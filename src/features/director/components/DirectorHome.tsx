'use client'
// Sends a Logistics Director from /home to his workspace (not while he acts as a Logistics Manager).
// 15 Dec: a Director who also holds a Logistics Manager seat chooses at sign-in, once per browser tab,
// whether he works as LOGISTICS DIRECTOR (/director) or as LOGISTICS MANAGER of one of those companies.
import { useEffect, useState } from 'react'
import { usePathname, useRouter } from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import { startPageOr } from '@/infra/session/auth'
import {
  actAsCurrent,
  actAsInternalStop,
  actAsManagerStart,
  actAsManagerStop,
  directorOverview,
} from '../data/director'
import { rowsOf, whyNot } from '@/shared/lib/answers'

const GOLD = '#EAB308',
  GREEN = '#22C55E',
  FLAG = 'byk_role_tab'
type Co = { id: string; name: string; i_am_lm?: boolean }
const font = "'Poppins',sans-serif"

function picked() {
  try {
    return !!sessionStorage.getItem(FLAG)
  } catch {
    return true
  }
}
function setPicked() {
  try {
    sessionStorage.setItem(FLAG, '1')
  } catch {}
}

/** The organizations this person manages as well, once per sign-in, when there is a choice to make */
function useSeats(supabase: ReturnType<typeof createClient>) {
  const path = usePathname()
  const router = useRouter()
  const [seats, setSeats] = useState<Co[] | null>(null)
  const [cur, setCur] = useState<{ internal_user_id?: string | null; manager_customer_id?: string | null } | null>(null)
  useEffect(() => {
    const home = path === '/home' || path === '/dashboard'
    // the chooser shows on whatever page the sign-in lands on (/home is sent on to /inbox); the old redirect stays /home-only
    if (!home && picked()) return
    let live = true
    actAsCurrent(supabase).then(async ({ data }) => {
      if (!live || !data?.director) return
      if (!picked()) {
        const { data: ov, error } = await directorOverview(supabase)
        if (!live || error) return // unread: asked again on the next page, the choice is not skipped for the whole visit
        const lm = rowsOf<Co>(ov).filter(c => c.i_am_lm)
        if (lm.length) {
          setCur(data)
          setSeats(lm)
          return
        }
        setPicked()
      }
      if (home && !data.manager_customer_id) router.replace('/director')
    })
    return () => {
      live = false
    }
  }, [path, supabase, router])

  return { seats, setSeats, cur }
}

function Question({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000, // above My MAP in full screen
        background: 'var(--byk-bg)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        fontFamily: font,
      }}
    >
      <div
        style={{
          position: 'fixed',
          top: 0,
          insetInlineStart: 0,
          insetInlineEnd: 0,
          height: 3,
          background: 'linear-gradient(90deg,#129AF1,#4754E8,#8844F5)',
        }}
      />
      <div
        style={{
          width: '100%',
          maxWidth: 440,
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderRadius: 12,
          padding: '32px 28px',
          boxShadow: '0 0 60px rgba(18,154,241,0.06)',
        }}
      >
        <div
          style={{
            fontWeight: 800,
            fontSize: 18,
            color: 'var(--byk-text)',
            letterSpacing: '0.03em',
            textAlign: 'center',
          }}
        >
          HOW DO YOU WANT TO WORK?
        </div>
        <div style={{ fontSize: 13, color: 'var(--byk-sub)', textAlign: 'center', margin: '8px 0 22px' }}>
          You are a Logistics Director and also a Logistics Manager. Choose one for this sign-in.
        </div>
        {children}
      </div>
    </div>
  )
}

export default function DirectorHome() {
  const [supabase] = useState(() => createClient())
  const router = useRouter()
  const { seats, setSeats, cur } = useSeats(supabase)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const stay = (why: string) => {
    setErr(why)
    setBusy('')
  }
  async function asDirector() {
    setBusy('ld')
    setErr('')
    const refused =
      (cur?.internal_user_id && whyNot(await actAsInternalStop(supabase))) ||
      (cur?.manager_customer_id && whyNot(await actAsManagerStop(supabase)))
    if (refused) return stay(refused)
    setPicked()
    setSeats(null)
    window.dispatchEvent(new Event('bykonsol-act-as'))
    router.replace(await startPageOr(supabase, '/director'))
    router.refresh()
  }
  async function asManager(id: string) {
    setBusy(id)
    setErr('')
    const refused =
      (cur?.internal_user_id && whyNot(await actAsInternalStop(supabase))) ||
      whyNot(await actAsManagerStart(supabase, { p_customer: id }))
    if (refused) return stay(refused)
    setPicked()
    window.location.href = '/start'
  }

  if (!seats) return null
  const box = (c: string, on: boolean): React.CSSProperties => ({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 4,
    width: '100%',
    textAlign: 'start',
    background: 'var(--byk-bg)',
    border: `1px solid ${on ? c : 'var(--byk-border)'}`,
    borderInlineStart: `4px solid ${c}`,
    borderRadius: 8,
    padding: '14px 16px',
    cursor: busy ? 'wait' : 'pointer',
    opacity: busy && !on ? 0.5 : 1,
    fontFamily: font,
  })
  return (
    <Question>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button type="button" disabled={!!busy} onClick={asDirector} style={box(GOLD, busy === 'ld')}>
          <span style={{ fontWeight: 700, fontSize: 14, color: GOLD, letterSpacing: '0.03em' }}>
            LOGISTICS DIRECTOR
          </span>
          <span style={{ fontSize: 13, color: 'var(--byk-dim)' }}>All your organizations together</span>
        </button>
        {seats.map(c => (
          <button
            key={c.id}
            type="button"
            disabled={!!busy}
            onClick={() => asManager(c.id)}
            style={box(GREEN, busy === c.id)}
          >
            <span style={{ fontWeight: 700, fontSize: 14, color: GREEN, letterSpacing: '0.03em' }}>
              LOGISTICS MANAGER
            </span>
            <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--byk-text)' }}>{c.name}</span>
            <span style={{ fontSize: 13, color: 'var(--byk-dim)' }}>Inside this organization only</span>
          </button>
        ))}
      </div>
      {err && (
        <div
          style={{
            marginTop: 14,
            background: 'rgba(251,113,133,0.1)',
            border: '1px solid rgba(251,113,133,0.3)',
            borderRadius: 6,
            padding: '8px 12px',
            color: '#FB7185',
            fontSize: 14,
          }}
        >
          {err}
        </div>
      )}
    </Question>
  )
}
