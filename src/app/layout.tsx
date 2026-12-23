import type { Metadata, Viewport } from 'next'
import { headers } from 'next/headers'
import './globals.css'
import './theme-text.css'
import { readSiteTab } from '@/lib/siteTab'
import { getLocale, dirOf } from '@/infra/i18n/server'
import { I18nProvider } from '@/infra/i18n/client'
import RefreshOnReturn from '@/components/RefreshOnReturn'
import BCacheGate from '@/infra/cache/BCacheGate'
import { STANDALONE_JS } from '@/lib/pwa'
import { readOwnIconsCss } from '@/lib/siteIcons'
import { OWN_ICONS_STYLE } from '@/shared/lib/ownIcons'

// Every page shows the same tab: the title and icon the Portal Super Admin sets in the website editor
export async function generateMetadata(): Promise<Metadata> {
  const tab = await readSiteTab()
  return {
    title: { absolute: tab.title },
    description: 'End-to-end logistics orchestration: FIN · FOU · LIN · LOU · CDZ',
    icons: {
      icon: `/api/site-icon?v=${tab.version}`,
      shortcut: `/api/site-icon?v=${tab.version}`,
      apple: `/api/site-icon?v=${tab.version}`,
    },
    openGraph: {
      title: tab.title,
      description: 'End-to-end logistics orchestration: FIN · FOU · LIN · LOU · CDZ',
      siteName: tab.title,
    },
  }
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#06080D',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') || undefined
  const [locale, ownIcons] = await Promise.all([getLocale(), readOwnIconsCss()])
  return (
    <html lang={locale} dir={dirOf(locale)} suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/pwa/apple-180.png" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="ByKONSOL" />
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html:
              "window.__bykInstall=null;window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__bykInstall=e;window.dispatchEvent(new Event('byk-install'))})",
          }}
        />
        {/* Installed app: always start with the language chooser (also for apps installed when the start page was /home) */}
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `try{if(${STANDALONE_JS}&&!sessionStorage.getItem('byk_gate_tab')&&location.pathname!=='/'&&location.pathname.indexOf('/auth/')!==0)location.replace('/')}catch(e){}`,
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {locale === 'ar' && (
          <link
            rel="stylesheet"
            href="https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;600;700&display=swap"
          />
        )}
        {locale === 'zh-CN' && (
          <link
            rel="stylesheet"
            href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;600;700&display=swap"
          />
        )}
        <meta name="theme-color" content="#06080D" />
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html:
              // theme base + the chosen theme's colours (features/appearance) before the first paint
              "try{var t=localStorage.getItem('byk-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t;var c=localStorage.getItem('byk-theme-css');if(c){var s=document.createElement('style');s.id='byk-theme-css';s.textContent=c;document.head.appendChild(s)}}catch(e){}",
          }}
        />
        {/* pictures uploaded in PLATFORM > ICON LIBRARY; suppressed because the library itself refreshes the text */}
        <style
          id={OWN_ICONS_STYLE}
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: ownIcons }}
        />
      </head>
      <body style={{ background: 'var(--byk-bg)', color: 'var(--byk-text)', fontFamily: "'Poppins',sans-serif" }}>
        <I18nProvider locale={locale}>
          <BCacheGate />
          <RefreshOnReturn />
          {children}
        </I18nProvider>
      </body>
    </html>
  )
}
