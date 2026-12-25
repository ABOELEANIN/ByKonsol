'use client'
import { useEffect, useState } from 'react'
import { LOCALES, LOCALE_NAMES, RTL, type Locale } from '@/infra/i18n/messages'
import { createClient } from '@/infra/supabase/client'
import { isStandalone, STANDALONE_JS } from '@/lib/pwa'
import { setMyLanguage } from '@/shared/data/reference'

type Theme = { bg?: string; a1?: string; a2?: string; a3?: string }

// Shown in every language at once, because the visitor has not chosen one yet
const PICK: Record<Locale, string> = {
  en: 'Choose your language',
  ar: 'اختر لغتك',
  tr: 'Dilinizi seçin',
  fr: 'Choisissez votre langue',
  es: 'Elija su idioma',
  'zh-CN': '选择您的语言',
  de: 'Wählen Sie Ihre Sprache',
  hi: 'अपनी भाषा चुनें',
  pt: 'Escolha seu idioma',
  ja: '言語を選択してください',
  ru: 'Выберите язык',
  ko: '언어를 선택하세요',
}
export const CHANGE: Record<Locale, string> = {
  en: 'Change language',
  ar: 'تغيير اللغة',
  tr: 'Dili değiştir',
  fr: 'Changer de langue',
  es: 'Cambiar idioma',
  'zh-CN': '更改语言',
  de: 'Sprache ändern',
  hi: 'भाषा बदलें',
  pt: 'Alterar idioma',
  ja: '言語を変更',
  ru: 'Сменить язык',
  ko: '언어 변경',
}
const EN_NAME: Record<Locale, string> = {
  en: 'English',
  ar: 'Arabic',
  tr: 'Turkish',
  fr: 'French',
  es: 'Spanish',
  'zh-CN': 'Chinese (Simplified)',
  de: 'German',
  hi: 'Hindi',
  pt: 'Portuguese',
  ja: 'Japanese',
  ru: 'Russian',
  ko: 'Korean',
}
const FONT =
  "'Exo 2','Poppins','Noto Sans Arabic','Noto Sans SC','Noto Sans JP','Noto Sans KR','Noto Sans Devanagari',sans-serif"

/** Saves the language (cookie, this tab, the profile when signed in), then reloads; the installed app goes on to sign-in */
export function chooseLanguage(l: Locale, next?: string) {
  document.cookie = `byk_lang=${l}; path=/; max-age=31536000; samesite=lax`
  // Session cookie: the chooser shows again on the next browser visit
  document.cookie = 'byk_gate=1; path=/; samesite=lax'
  try {
    localStorage.setItem('byk_lang_chosen', l)
    sessionStorage.setItem('byk_gate_tab', '1')
  } catch {}
  // Signed-in visitors also keep it on their profile (ignored for visitors)
  // The installed app skips the website and opens the sign-in page
  const target = next ?? (isStandalone() ? '/login' : null)
  const go = () => {
    clearTimeout(late)
    if (target) window.location.replace(target)
    else window.location.reload()
  }
  // The page does not wait longer than this for the profile
  const late = setTimeout(go, 1500)
  Promise.resolve(setMyLanguage(createClient(), { p_lang: l }))
    .catch(() => {})
    .finally(go)
}

/** Full-screen language chooser shown before the landing page until the visitor picks a language */
export default function LanguageGate({ theme, suggested }: { theme?: Theme; suggested?: Locale }) {
  const a1 = theme?.a1 || '#00E5FF',
    a2 = theme?.a2 || '#7C4DFF',
    bg = theme?.bg || '#06080D'
  return (
    <div
      translate="no"
      className="byk-lang-gate"
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 16px',
        boxSizing: 'border-box',
        background: `radial-gradient(ellipse at 20% 10%, ${a1}22, transparent 55%), radial-gradient(ellipse at 80% 90%, ${a2}22, transparent 55%), ${bg}`,
        color: '#E8EEF6',
        fontFamily: FONT,
      }}
    >
      <style>{`.byk-lang-gate button{transition:transform .15s,border-color .15s,box-shadow .15s}.byk-lang-gate button:hover,.byk-lang-gate button:focus-visible{transform:translateY(-2px);border-color:${a1};box-shadow:0 0 0 1px ${a1},0 8px 28px ${a1}33;outline:none}`}</style>
      <main style={{ width: '100%', maxWidth: 880, textAlign: 'center' }}>
        <div
          style={{
            fontFamily: "'Orbitron',sans-serif",
            fontWeight: 900,
            fontSize: 30,
            letterSpacing: 3,
            marginBottom: 8,
          }}
        >
          <span style={{ color: a1 }}>My</span>Logistics
        </div>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: '4px 14px',
            fontSize: 14,
            color: '#9FB0C3',
            marginBottom: 28,
          }}
        >
          {LOCALES.map(l => (
            <span key={l} lang={l} dir={RTL.includes(l) ? 'rtl' : 'ltr'}>
              {PICK[l]}
            </span>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
          {LOCALES.map(l => (
            <button
              key={l}
              type="button"
              lang={l}
              dir={RTL.includes(l) ? 'rtl' : 'ltr'}
              onClick={() => chooseLanguage(l)}
              style={{
                position: 'relative',
                cursor: 'pointer',
                padding: '18px 14px',
                borderRadius: 12,
                background: 'rgba(255,255,255,0.04)',
                color: '#E8EEF6',
                fontFamily: FONT,
                border: `1px solid ${l === suggested ? a1 : 'rgba(255,255,255,0.14)'}`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span style={{ fontSize: 11, fontFamily: "'Share Tech Mono',monospace", letterSpacing: 2, color: a1 }}>
                {l.toUpperCase()}
              </span>
              <span style={{ fontSize: 24, fontWeight: 600 }}>{LOCALE_NAMES[l]}</span>
              <span dir="ltr" style={{ fontSize: 12, color: '#9FB0C3' }}>
                {EN_NAME[l]}
              </span>
              {l === suggested && (
                <span
                  aria-hidden
                  style={{
                    position: 'absolute',
                    top: 8,
                    insetInlineEnd: 10,
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    background: a1,
                  }}
                />
              )}
            </button>
          ))}
        </div>
      </main>
    </div>
  )
}

/** Small button on the landing page that shows the chosen language and opens the chooser again */
export function LanguageChip({ locale, theme, nonce }: { locale: Locale; theme?: Theme; nonce?: string }) {
  const [gate, setGate] = useState(true)
  useEffect(() => {
    try {
      if (sessionStorage.getItem('byk_gate_tab')) {
        setGate(false)
        // The installed app skips the website unless the home icon on the sign-in page asked for it
        if (isStandalone() && !sessionStorage.getItem('byk_site_tab')) window.location.replace('/login')
      }
    } catch {
      setGate(false)
    }
  }, [])
  const overlay = gate ? (
    <>
      <div
        id="byk-gate-ov"
        suppressHydrationWarning
        style={{ position: 'fixed', inset: 0, zIndex: 9999, overflowY: 'auto' }}
      >
        <LanguageGate theme={theme} suggested={locale} />
      </div>
      <script
        nonce={nonce}
        dangerouslySetInnerHTML={{
          __html: `try{if(sessionStorage.getItem('byk_gate_tab')){if(${STANDALONE_JS}&&!sessionStorage.getItem('byk_site_tab'))location.replace('/login');else document.getElementById('byk-gate-ov').style.display='none'}}catch(e){}`,
        }}
      />
    </>
  ) : null
  const reopen = () => {
    document.cookie = 'byk_lang=; path=/; max-age=0; samesite=lax'
    document.cookie = 'byk_gate=; path=/; max-age=0; samesite=lax'
    try {
      localStorage.removeItem('byk_lang_chosen')
      sessionStorage.removeItem('byk_gate_tab')
    } catch {}
    window.location.reload()
  }
  return (
    <>
      {overlay}
      <button
        type="button"
        translate="no"
        onClick={reopen}
        title={CHANGE[locale]}
        aria-label={`${LOCALE_NAMES[locale]} · ${CHANGE[locale]}`}
        style={{
          position: 'fixed',
          insetInlineStart: 16,
          bottom: 16,
          zIndex: 50,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          cursor: 'pointer',
          padding: '7px 12px',
          borderRadius: 20,
          background: 'rgba(6,8,13,0.85)',
          color: '#E8EEF6',
          border: '1px solid rgba(255,255,255,0.25)',
          fontFamily: FONT,
          fontSize: 13,
          backdropFilter: 'blur(6px)',
        }}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <circle cx="12" cy="12" r="10" />
          <line x1="2" y1="12" x2="22" y2="12" />
          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
        </svg>
        <span lang={locale}>{LOCALE_NAMES[locale]}</span>
      </button>
    </>
  )
}
