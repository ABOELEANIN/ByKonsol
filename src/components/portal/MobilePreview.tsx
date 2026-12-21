'use client'
// Mobile view (2026-12-15): only the Portal Super Admin gets a button that shows the current page inside a
// phone-sized frame, so the phone layout can be tested from a laptop. The frame is a same-site iframe, so the
// app's own phone styles apply. Nothing is shown inside the frame itself or on a real phone.
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'

type Dev = { name: string; w: number; h: number }
const DEVICES: Dev[] = [
  { name: 'iPhone 15', w: 393, h: 852 },
  { name: 'iPhone SE', w: 375, h: 667 },
  { name: 'Pixel 7', w: 412, h: 915 },
  { name: 'Galaxy S', w: 360, h: 780 },
  { name: 'iPad mini', w: 768, h: 1024 },
]
const KEY = 'byk_mv'
type St = { on: boolean; dev: number; land: boolean; fit: boolean; path: string }

function load(): St | null {
  try {
    const s = sessionStorage.getItem(KEY)
    return s ? (JSON.parse(s) as St) : null
  } catch {
    return null
  }
}

export default function MobilePreview() {
  const [ok, setOk] = useState(false)
  const [st, setSt] = useState<St>({ on: false, dev: 0, land: false, fit: true, path: '' })
  const [win, setWin] = useState({ w: 1200, h: 800 })
  const [nonce, setNonce] = useState(0)
  const frame = useRef<HTMLIFrameElement | null>(null)

  useEffect(() => {
    if (window.self !== window.top) return
    const saved = load()
    if (saved) setSt(saved)
    const sz = () => setWin({ w: window.innerWidth, h: window.innerHeight })
    sz()
    window.addEventListener('resize', sz)
    const sb: any = createClient()
    sb.auth.getUser().then(({ data }: any) => {
      const id = data?.user?.id
      if (!id) return
      // the stored role (not the acting role), so the switch stays while a Super Admin acts as someone else
      sb.from('users')
        .select('portal_role')
        .eq('id', id)
        .maybeSingle()
        .then(({ data: u }: any) => setOk(u?.portal_role === 'super_admin'))
    })
    return () => window.removeEventListener('resize', sz)
  }, [])

  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(st))
    } catch {
      /* private mode */
    }
  }, [st])

  const open = ok && st.on
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSt(s => ({ ...s, on: false }))
    }
    window.addEventListener('keydown', esc)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', esc)
    }
  }, [open])

  if (!ok) return null
  if (!open && win.w < 700) return null

  const btn = (active = false): CSSProperties => ({
    background: active ? '#A855F7' : 'transparent',
    color: active ? '#fff' : '#E5E7EB',
    border: '1px solid ' + (active ? '#A855F7' : '#4B5563'),
    borderRadius: 6,
    padding: '5px 10px',
    fontFamily: "'Poppins',sans-serif",
    fontSize: 11,
    letterSpacing: '0.04em',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  })
  const phone = (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="6" y="2" width="12" height="20" rx="2.5" />
      <line x1="11" y1="18" x2="13" y2="18" />
    </svg>
  )

  // 20 Dec: the closed button is a small round button with only the phone icon (owner); the tooltip says what it does
  const phoneBig = (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="6" y="2" width="12" height="20" rx="2.5" />
      <line x1="11" y1="18" x2="13" y2="18" />
    </svg>
  )

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setSt(s => ({ ...s, on: true, path: window.location.pathname + window.location.search }))}
        title="See this page as it looks on a phone (only the Super Admin sees this)"
        aria-label="Mobile view"
        style={{
          position: 'fixed',
          right: 16,
          bottom: 16,
          zIndex: 9990,
          width: 40,
          height: 40,
          padding: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#A855F7',
          color: '#fff',
          border: 'none',
          borderRadius: '50%',
          boxShadow: '0 4px 14px rgba(0,0,0,.35)',
          cursor: 'pointer',
          opacity: 0.9,
        }}
      >
        {phoneBig}
      </button>
    )
  }

  const d = DEVICES[st.dev] || DEVICES[0]
  const w = st.land ? d.h : d.w,
    h = st.land ? d.w : d.h
  const bezel = 12,
    barH = 58
  const scale = st.fit ? Math.min(1, (win.w - 40) / (w + bezel * 2), (win.h - barH - 30) / (h + bezel * 2)) : 1
  const src = st.path || '/'
  const savePath = () => {
    try {
      const l = frame.current?.contentWindow?.location
      if (l && l.pathname) setSt(s => ({ ...s, path: l.pathname + l.search }))
    } catch {
      /* another site */
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9995,
        background: 'rgba(8,10,16,.94)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div
        style={{
          height: barH,
          flex: '0 0 auto',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '0 14px',
          borderBottom: '1px solid #1F2937',
          flexWrap: 'wrap',
          overflowX: 'auto',
        }}
      >
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            color: '#A855F7',
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            letterSpacing: '0.06em',
            marginRight: 6,
          }}
        >
          {phone}
          <span>MOBILE VIEW</span>
        </span>
        {DEVICES.map((x, i) => (
          <button key={x.name} type="button" style={btn(i === st.dev)} onClick={() => setSt(s => ({ ...s, dev: i }))}>
            {x.name}
          </button>
        ))}
        <button type="button" style={btn(st.land)} onClick={() => setSt(s => ({ ...s, land: !s.land }))}>
          ⟳ <span>ROTATE</span>
        </button>
        <button type="button" style={btn(!st.fit)} onClick={() => setSt(s => ({ ...s, fit: !s.fit }))}>
          <span>{st.fit ? 'ACTUAL SIZE' : 'FIT TO SCREEN'}</span>
        </button>
        <button
          type="button"
          style={btn()}
          onClick={() => {
            try {
              frame.current?.contentWindow?.history.back()
            } catch {
              /* ignore */
            }
          }}
        >
          ← <span>BACK</span>
        </button>
        <button
          type="button"
          style={btn()}
          onClick={() => {
            savePath()
            setNonce(n => n + 1)
          }}
        >
          ↻ <span>RELOAD</span>
        </button>
        <span style={{ color: '#9CA3AF', fontFamily: 'monospace', fontSize: 11, marginLeft: 4 }}>
          {w} × {h}
          {scale < 1 ? ` · ${Math.round(scale * 100)}%` : ''}
        </span>
        <button
          type="button"
          style={{ ...btn(), marginLeft: 'auto', borderColor: '#EF4444', color: '#FCA5A5' }}
          onClick={() => setSt(s => ({ ...s, on: false }))}
        >
          ✕ <span>EXIT MOBILE VIEW</span>
        </button>
      </div>
      <div
        style={{
          flex: 1,
          overflow: 'auto',
          display: 'flex',
          alignItems: st.fit ? 'center' : 'flex-start',
          justifyContent: 'center',
          padding: st.fit ? 0 : 20,
        }}
      >
        <div style={{ width: (w + bezel * 2) * scale, height: (h + bezel * 2) * scale, flex: '0 0 auto' }}>
          <div
            style={{
              width: w + bezel * 2,
              height: h + bezel * 2,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
              background: '#0B0B0F',
              borderRadius: 38,
              padding: bezel,
              boxShadow: '0 0 0 2px #374151, 0 20px 60px rgba(0,0,0,.6)',
              boxSizing: 'border-box',
            }}
          >
            <iframe
              key={nonce + ':' + w + 'x' + h}
              ref={frame}
              src={src}
              onLoad={savePath}
              title="Mobile view"
              style={{ width: w, height: h, border: 'none', borderRadius: 28, background: '#fff', display: 'block' }}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
