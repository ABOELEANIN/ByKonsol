'use client'
import { useEffect, useRef, useState } from 'react'
import Link from '@/shared/lib/nav'
import { LOCALES, LOCALE_NAMES, RTL, type Locale } from '@/infra/i18n/messages'
import { useLocale } from '@/infra/i18n/client'
import { CHANGE, chooseLanguage } from '@/components/landing/LanguageGate'

// Kept here in all 12 languages, like the language chooser, so the sign-in page needs no dictionary rows
const HOME: Record<Locale, string> = {
  en: 'Home page',
  ar: 'الصفحة الرئيسية',
  tr: 'Ana sayfa',
  fr: "Page d'accueil",
  es: 'Página de inicio',
  'zh-CN': '首页',
  de: 'Startseite',
  hi: 'होम पेज',
  pt: 'Página inicial',
  ja: 'ホームページ',
  ru: 'Главная страница',
  ko: '홈페이지',
}

const btn: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  height: 30,
  padding: '0 10px',
  background: 'var(--byk-surface)',
  border: '1px solid var(--byk-muted)',
  borderRadius: 6,
  color: 'var(--byk-text)',
  fontSize: 12,
  cursor: 'pointer',
  textDecoration: 'none',
  fontFamily: "'Poppins','Noto Sans Arabic','Noto Sans SC',sans-serif",
}

/** Top-left of the sign-in page: home page icon and language picker (browser and installed app) */
export default function LoginLanguageMenu() {
  const locale = useLocale()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])
  const pick = (l: Locale) => {
    setOpen(false)
    if (l === locale) return
    setBusy(true)
    chooseLanguage(l, window.location.pathname + window.location.search)
  }
  return (
    <div
      ref={box}
      className="byk-sign-top"
      translate="no"
      style={{ position: 'fixed', top: 14, insetInlineStart: 14, zIndex: 50, display: 'flex', gap: 8 }}
    >
      <Link
        href="/"
        onClick={() => {
          // Lets the installed app show the website this time instead of going back to sign-in
          try {
            sessionStorage.setItem('byk_site_tab', '1')
          } catch {}
        }}
        title={HOME[locale]}
        aria-label={HOME[locale]}
        style={btn}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V21h5v-6h4v6h5V9.5" />
        </svg>
      </Link>
      <div style={{ position: 'relative' }}>
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          disabled={busy}
          title={CHANGE[locale]}
          aria-label={`${LOCALE_NAMES[locale]} · ${CHANGE[locale]}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          style={btn}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="12" cy="12" r="10" />
            <line x1="2" y1="12" x2="22" y2="12" />
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
          </svg>
          <span lang={locale}>{LOCALE_NAMES[locale]}</span>
          <span aria-hidden style={{ fontSize: 9, opacity: 0.7 }}>
            ▼
          </span>
        </button>
        {open && (
          <ul
            role="listbox"
            aria-label={CHANGE[locale]}
            style={{
              position: 'absolute',
              top: 'calc(100% + 6px)',
              insetInlineStart: 0,
              margin: 0,
              padding: 4,
              listStyle: 'none',
              minWidth: 170,
              maxHeight: 'calc(100vh - 70px)',
              overflowY: 'auto',
              background: 'var(--byk-surface)',
              border: '1px solid var(--byk-muted)',
              borderRadius: 8,
              boxShadow: '0 10px 30px rgba(0,0,0,.35)',
            }}
          >
            {LOCALES.map(l => (
              <li key={l} role="option" aria-selected={l === locale}>
                <button
                  type="button"
                  lang={l}
                  dir={RTL.includes(l) ? 'rtl' : 'ltr'}
                  onClick={() => pick(l)}
                  style={{
                    ...btn,
                    width: '100%',
                    justifyContent: 'space-between',
                    border: 'none',
                    background: l === locale ? 'var(--byk-muted)' : 'transparent',
                  }}
                >
                  <span>{LOCALE_NAMES[l]}</span>
                  <span style={{ fontSize: 10, opacity: 0.6, fontFamily: 'monospace' }}>{l.toUpperCase()}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
