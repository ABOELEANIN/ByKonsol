'use client'
import { useRouter } from '@/shared/lib/nav'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { setMyLanguage } from '@/shared/data/reference'
import { LOCALES, LOCALE_NAMES, type Locale } from '@/infra/i18n/messages'
import { useLocale, useT } from '@/infra/i18n/client'

/** Language picker: saves the choice on the user's profile and in a cookie, then reloads the page in that language */
export default function LanguageSwitch({ compact }: { compact?: boolean }) {
  const locale = useLocale()
  const t = useT()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const change = async (l: Locale) => {
    setBusy(true)
    document.cookie = `byk_lang=${l}; path=/; max-age=31536000; samesite=lax`
    try {
      await setMyLanguage(createClient(), { p_lang: l })
    } catch {}
    router.refresh()
    setBusy(false)
  }
  return (
    <select
      aria-label={t('Language')}
      title={t('Language')}
      value={locale}
      disabled={busy}
      onChange={e => change(e.target.value as Locale)}
      style={{
        background: 'transparent',
        color: 'var(--byk-sub)',
        border: '1px solid var(--byk-muted)',
        borderRadius: 4,
        padding: compact ? '1px 2px' : '2px 6px',
        fontFamily: "'Poppins','Noto Sans Arabic','Noto Sans SC',sans-serif",
        fontSize: 12,
        cursor: 'pointer',
        maxWidth: compact ? 74 : 120,
      }}
    >
      {LOCALES.map(l => (
        <option key={l} value={l}>
          {LOCALE_NAMES[l]}
        </option>
      ))}
    </select>
  )
}
