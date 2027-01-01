'use client'
import { useEffect, useState } from 'react'
import { usePathname } from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import { sync, onProgress, clearCache } from '@/infra/cache/bcache'

// Loads the browser cache after sign-in. The first time (empty cache) it shows a short "preparing" screen;
// later checks run quietly. Signing out empties the cache.
const SKIP = (p: string) => p === '/' || p.startsWith('/login') || p.startsWith('/auth') || p.startsWith('/api')

/** The pictures of the earth are big: only who may use My MAP gets them. Asked once for each opening of the app. */
let mapAsked = false
async function warmMap(sb: ReturnType<typeof createClient>) {
  if (mapAsked) return
  mapAsked = true
  const { data, error } = await sb.rpc('fn_may_use_my_map')
  if (error) mapAsked = false // asked again at the next check
  if (!data) return
  const { warmWorld } = await import('@/infra/cache/mapcache')
  warmWorld()
}

export default function BCacheGate() {
  const path = usePathname() || '/'
  const [st, setSt] = useState<{ busy: boolean; done: number; total: number; first: boolean }>({
    busy: false,
    done: 0,
    total: 0,
    first: false,
  })
  useEffect(() => onProgress(setSt), [])
  useEffect(() => {
    const sb = createClient()
    const { data } = sb.auth.onAuthStateChange((ev: string) => {
      if (ev === 'SIGNED_OUT') {
        clearCache()
      }
    })
    const run = (force = false) => {
      sb.auth.getSession().then(({ data: d }) => {
        if (d?.session) {
          sync(force)
          warmMap(sb).catch(() => {})
        } else {
          clearCache()
        }
      })
    }
    if (!SKIP(path)) run(true)
    else {
      // The sign-out button ends the session on the server and opens the sign-in page: no SIGNED_OUT event arrives here.
      sb.auth.getSession().then(({ data: d }) => {
        if (!d?.session) clearCache()
      })
    }
    const onFocus = () => {
      if (!SKIP(location.pathname)) run()
    }
    window.addEventListener('focus', onFocus)
    const t = setInterval(() => {
      if (!SKIP(location.pathname) && document.visibilityState === 'visible') run(true)
    }, 5 * 60_000)
    return () => {
      data?.subscription?.unsubscribe()
      window.removeEventListener('focus', onFocus)
      clearInterval(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only; later pages are handled by the path effect below
  }, [])
  useEffect(() => {
    if (!SKIP(path)) sync(true)
  }, [path]) // every page change re-checks who the user is (act-as / company switch)

  if (!st.first || !st.busy) return null
  const pct = st.total ? Math.round((st.done / st.total) * 100) : 0
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(4,17,26,.82)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Fixed colours (not theme variables): the box must stay readable in light and dark themes alike. */}
      <div
        style={{
          width: 380,
          maxWidth: '86vw',
          background: '#0E1320',
          border: '1px solid #334155',
          borderRadius: 12,
          padding: '24px 26px',
          color: '#FFFFFF',
          textAlign: 'center',
          boxShadow: '0 12px 40px rgba(0,0,0,.5)',
        }}
      >
        <div style={{ fontWeight: 700, letterSpacing: 1, fontSize: 16, color: '#FFFFFF' }}>PREPARING YOUR DATA</div>
        <div style={{ fontSize: 14, lineHeight: 1.5, color: '#CBD5E1', margin: '10px 0 18px' }}>
          This is done once after you sign in. Searches and lists will be faster.
        </div>
        <div style={{ height: 8, borderRadius: 4, background: '#334155', overflow: 'hidden', direction: 'ltr' }}>
          <div style={{ width: pct + '%', height: '100%', background: '#22C55E', transition: 'width .2s' }} />
        </div>
        <div style={{ fontSize: 13, fontWeight: 600, color: '#FFFFFF', marginTop: 10, direction: 'ltr' }}>{pct}%</div>
      </div>
    </div>
  )
}
