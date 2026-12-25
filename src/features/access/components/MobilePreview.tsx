'use client'
// Mobile view (2026-12-15): only the Portal Super Admin gets a button that shows the current page inside a
// phone-sized frame, so the phone layout can be tested from a laptop. The frame is a same-site iframe, so the
// app's own phone styles apply. Nothing is shown inside the frame itself or on a real phone.
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'
import { storedRole } from '../data/access'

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

const PhoneIcon = ({ size }: { size: number }) => (
  <svg
    width={size}
    height={size}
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

/** Whether the button may be shown, what is open in the frame and how large the window is */
function usePreview() {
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
    const sb = createClient()
    sb.auth.getUser().then(({ data }) => {
      const id = data?.user?.id
      if (!id) return
      // the stored role (not the acting role), so the switch stays while a Super Admin acts as someone else
      storedRole(sb, id).then(({ data: u }) => setOk(u?.portal_role === 'super_admin'))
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
  const savePath = () => {
    try {
      const l = frame.current?.contentWindow?.location
      if (l && l.pathname) setSt(s => ({ ...s, path: l.pathname + l.search }))
    } catch {
      /* another site */
    }
  }
  return { ok, open, st, setSt, win, nonce, setNonce, frame, savePath }
}
type Model = ReturnType<typeof usePreview>

const BEZEL = 12
const BAR_H = 58
/** The size of the chosen device as it is held, and how much smaller it is drawn to fit the window */
function sizeOf({ st, win }: Model) {
  const d = DEVICES[st.dev] || DEVICES[0]
  const [w, h] = st.land ? [d.h, d.w] : [d.w, d.h]
  const fit = Math.min(1, (win.w - 40) / (w + BEZEL * 2), (win.h - BAR_H - 30) / (h + BEZEL * 2))
  return { w, h, scale: st.fit ? fit : 1 }
}

// 20 Dec: the closed button is a small round button with only the phone icon (owner); the tooltip says what it does
function OpenButton({ setSt }: Model) {
  return (
    <button
      type="button"
      className="byk-mv-open"
      onClick={() => setSt(s => ({ ...s, on: true, path: window.location.pathname + window.location.search }))}
      title="See this page as it looks on a phone (only the Super Admin sees this)"
      aria-label="Mobile view"
      style={{
        position: 'fixed',
        insetInlineEnd: 16,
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
      <PhoneIcon size={20} />
    </button>
  )
}

function Bar({ m }: { m: Model }) {
  const { st, setSt, setNonce, frame, savePath } = m
  const { w, h, scale } = sizeOf(m)
  return (
    <div
      style={{
        height: BAR_H,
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
          marginInlineEnd: 6,
        }}
      >
        <PhoneIcon size={14} />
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
        <span className="byk-flip">←</span> <span>BACK</span>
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
      <span style={{ color: '#9CA3AF', fontFamily: 'monospace', fontSize: 11, marginInlineStart: 4 }}>
        {w} × {h}
        {scale < 1 ? ` · ${Math.round(scale * 100)}%` : ''}
      </span>
      <button
        type="button"
        style={{ ...btn(), marginInlineStart: 'auto', borderColor: '#EF4444', color: '#FCA5A5' }}
        onClick={() => setSt(s => ({ ...s, on: false }))}
      >
        ✕ <span>EXIT MOBILE VIEW</span>
      </button>
    </div>
  )
}

function Stage({ m }: { m: Model }) {
  const { st, nonce, frame, savePath } = m
  const { w, h, scale } = sizeOf(m)
  return (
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
      <div style={{ width: (w + BEZEL * 2) * scale, height: (h + BEZEL * 2) * scale, flex: '0 0 auto' }}>
        <div
          style={{
            width: w + BEZEL * 2,
            height: h + BEZEL * 2,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            background: '#0B0B0F',
            borderRadius: 38,
            padding: BEZEL,
            boxShadow: '0 0 0 2px #374151, 0 20px 60px rgba(0,0,0,.6)',
            boxSizing: 'border-box',
          }}
        >
          <iframe
            key={nonce + ':' + w + 'x' + h}
            ref={frame}
            src={st.path || '/'}
            onLoad={savePath}
            title="Mobile view"
            style={{ width: w, height: h, border: 'none', borderRadius: 28, background: '#fff', display: 'block' }}
          />
        </div>
      </div>
    </div>
  )
}

export default function MobilePreview() {
  const m = usePreview()
  if (!m.ok) return null
  if (!m.open) return m.win.w < 700 ? null : <OpenButton {...m} />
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
      <Bar m={m} />
      <Stage m={m} />
    </div>
  )
}
