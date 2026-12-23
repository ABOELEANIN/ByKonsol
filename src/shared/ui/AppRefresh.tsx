'use client'
// Refresh button for the top bar (the installed app window has no browser reload)
// + "Install app" button shown only when Chrome/Edge offer installation and the app is not installed yet.
import { useEffect, useState, type CSSProperties } from 'react'

type BIP = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: string }> }
declare global {
  interface Window {
    __bykInstall?: BIP | null
  }
}

const btn: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  height: 32,
  padding: '0 10px',
  borderRadius: 8,
  border: '1px solid var(--byk-border)',
  background: 'transparent',
  color: 'var(--byk-text)',
  cursor: 'pointer',
  fontFamily: "'Poppins',sans-serif",
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: '0.02em',
  whiteSpace: 'nowrap',
}

export default function AppRefresh({ compact = false }: { compact?: boolean }) {
  const [canInstall, setCanInstall] = useState(false)
  const [spin, setSpin] = useState(false)
  useEffect(() => {
    const standalone = () =>
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    const sync = () => setCanInstall(!!window.__bykInstall && !standalone())
    const done = () => {
      window.__bykInstall = null
      setCanInstall(false)
    }
    sync()
    window.addEventListener('byk-install', sync)
    window.addEventListener('appinstalled', done)
    return () => {
      window.removeEventListener('byk-install', sync)
      window.removeEventListener('appinstalled', done)
    }
  }, [])
  const install = async () => {
    const e = window.__bykInstall
    if (!e) return
    await e.prompt()
    try {
      const r = await e.userChoice
      if (r?.outcome === 'accepted') {
        window.__bykInstall = null
        setCanInstall(false)
      }
    } catch {
      /* ignore */
    }
  }
  const reload = () => {
    setSpin(true)
    window.location.reload()
  }
  return (
    <span className="byk-apprefresh" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
      {canInstall && (
        <button
          type="button"
          onClick={install}
          title="Install ByKonsol as a desktop app"
          aria-label="Install app"
          style={btn}
        >
          <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>
            ⤓
          </span>
          {!compact && <span>Install app</span>}
        </button>
      )}
      <button type="button" onClick={reload} title="Reload this page" aria-label="Refresh" style={btn}>
        <span
          aria-hidden
          style={{
            fontSize: 15,
            lineHeight: 1,
            display: 'inline-block',
            transition: 'transform .6s',
            transform: spin ? 'rotate(360deg)' : 'none',
          }}
        >
          ↻
        </span>
        {!compact && <span>Refresh</span>}
      </button>
    </span>
  )
}
