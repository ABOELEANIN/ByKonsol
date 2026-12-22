// v4 - role-aware sidebar
'use client'
import AppRefresh from '@/shared/ui/AppRefresh'
import CacheSize from '@/shared/ui/CacheSize'
import Link from 'next/link'
import { useNavLayout, buildTree, NavTree } from './NavLayout'
import { useEffect, useId, useState } from 'react'
import { usePathname } from 'next/navigation'
import LanguageSwitch from '@/shared/ui/LanguageSwitch'
import { useT } from '@/infra/i18n/client'
import ThemeToggle from '@/shared/ui/ThemeToggle'
import { PlusBox } from '@/shared/ui/Collapse'
import { createClient } from '@/infra/supabase/client'
import { useCustomsOn } from '@/features/customs/settings'
import { useFeatures, featureAllows, useModuleBadgeSplit } from '@/features/company/features'
import { useAppearance } from '@/features/appearance'
import { ActAsButton, UpgradeButton } from '@/features/access'

/** Lets someone who signs in with a username add Google or LinkedIn as another way in. */
function SocialLinks() {
  const [have, setHave] = useState<Set<string> | null>(null)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    createClient()
      .auth.getUserIdentities()
      .then(({ data }) => setHave(new Set((data?.identities || []).map(i => i.provider))))
      .catch(() => setHave(null))
    const q = new URLSearchParams(window.location.search)
    if (q.get('linked')) setMsg(`${q.get('linked') === 'google' ? 'Google' : 'LinkedIn'} linked`)
    if (q.get('link_error')) setMsg(q.get('link_error')!)
  }, [])
  const link = async (provider: 'google' | 'linkedin_oidc') => {
    const { error } = await createClient().auth.linkIdentity({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback?link=1&provider=${provider}` },
    })
    if (error)
      setMsg(
        /manual linking/i.test(error.message)
          ? 'Linking is not switched on yet'
          : /not enabled/i.test(error.message)
            ? 'That sign-in is not switched on yet'
            : error.message,
      )
  }
  if (!have) return null
  const chip = (p: 'google' | 'linkedin_oidc', label: string, color: string) =>
    have.has(p) ? (
      <span
        key={p}
        title={`You can sign in with ${label}`}
        style={{
          fontFamily: "'Poppins',sans-serif",
          fontSize: 11,
          color,
          letterSpacing: '0.03em',
          whiteSpace: 'nowrap',
        }}
      >
        {label.slice(0, 1)} ✓
      </span>
    ) : (
      <button
        key={p}
        type="button"
        onClick={() => link(p)}
        title={msg || `Add ${label} as a way to sign in`}
        style={{
          background: 'transparent',
          border: `1px solid ${color}`,
          color,
          borderRadius: 3,
          padding: '1px 5px',
          fontFamily: "'Poppins',sans-serif",
          fontSize: 11,
          letterSpacing: '0.03em',
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        +{label.toUpperCase()}
      </button>
    )
  return (
    <span style={{ display: 'flex', gap: 4, alignItems: 'center' }} title={msg}>
      {chip('google', 'Google', '#4285F4')}
      {chip('linkedin_oidc', 'LinkedIn', '#0A66C2')}
    </span>
  )
}

const BykMark = ({ size = 32 }: { size?: number }) => {
  const gradId = 'bykG' + useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="50%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#A855F7" />
        </linearGradient>
      </defs>
      <rect className="byk-mark-bg" width="80" height="80" rx="10" fill="#06080D" />
      <text x="20" y="63" fontFamily="Orbitron,sans-serif" fontWeight="900" fontSize="76" fill={`url(#${gradId})`}>
        K
      </text>
      <text
        x="3"
        y="73"
        fontFamily="Orbitron,sans-serif"
        fontWeight="900"
        fontSize="15"
        fill="#FFFFFF"
        letterSpacing="2"
        className="notranslate"
      >
        By
      </text>
    </svg>
  )
}

/** Colour-coded line icon per menu entry: same family = same hue (orders, reports, alerts). */
const NAV_ICONS: Record<string, [string, string]> = {
  '/profile': ['#38BDF8', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8|M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1'],
  '/document-settings': [
    '#0EA5E9',
    'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z|M14 2v6h6|M8 13h8|M8 17h5|M8 9h2',
  ],
  '/admin/sessions': [
    '#38BDF8',
    'M5 4h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1|M8 19h8|M12 15v4|M15 20h6v-1a2 2 0 0 0-2-2h-2',
  ],
  '/admin/settings': [
    '#A855F7',
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6|M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1',
  ],
  '/director': ['#EAB308', 'M3 21h18|M5 21V7l7-4 7 4v14|M9 21v-6h6v6|M9 10h.01|M15 10h.01'],
  '/lm-ld': [
    '#EAB308',
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2|M9 7a4 4 0 1 0 0 .01|M22 21v-2a4 4 0 0 0-3-3.87|M16 3.13a4 4 0 0 1 0 7.75',
  ],
  '/my-map': [
    '#10B981',
    'M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z|M15 5.764v15|M9 3.236v15',
  ],
  '/inbox/personal': ['#3B82F6', 'M3 5h18v14H3z|M3 7l9 6 9-6'],
  '/inbox/shared': [
    '#06B6D4',
    'M22 12h-6l-2 3h-4l-2-3H2|M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z',
  ],
  '/whatsapp': ['#25D366', 'M7.9 20A9 9 0 1 0 4 16.1L2 22z|M9 10h.01|M12 10h.01|M15 10h.01'],
  '/dashboard': ['#6366F1', 'M3 3h7v9H3z|M14 3h7v5h-7z|M14 12h7v9h-7z|M3 16h7v5H3z'],
  '/portal': [
    '#0EA5E9',
    'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z|M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z|M6.2 18.4a7 7 0 0 1 11.6 0',
  ],
  '/shipments': [
    '#38BDF8',
    'M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 .6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1|M19.38 20A11.6 11.6 0 0 0 21 14l-9-4-9 4c0 2.9.94 5.34 2.81 7.76|M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6|M12 10v4|M12 2v3',
  ],
  '/templates': ['#14B8A6', 'M3 3h8v8H3z|M13 13h8v8h-8z|M7 11v4a2 2 0 0 0 2 2h4'],
  '/assignments': ['#8B5CF6', 'M16 3l4 4-4 4|M20 7H4|M8 21l-4-4 4-4|M4 17h16'],
  '/admin/process-map': [
    '#0891B2',
    'M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z|M18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z|M12 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z|M6 9v1a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V9|M12 12v3',
  ],
  '/orders/purchase': [
    '#F97316',
    'M8 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2z|M19 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2z|M2 2h3l2.7 12.4a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 2-1.6L22 6H6',
  ],
  '/orders/sales': [
    '#22C55E',
    'M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z|M7.5 7.5h.01',
  ],
  '/stakeholders': [
    '#F59E0B',
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2|M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z|M22 21v-2a4 4 0 0 0-3-3.87|M16 3.13a4 4 0 0 1 0 7.75',
  ],
  '/partner-data': ['#FB923C', 'M3 10l9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z|M9 22V12h6v10'],
  '/organisation': [
    '#6366F1',
    'M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18z|M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2|M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2|M10 6h4|M10 10h4|M10 14h4|M10 18h4',
  ],
  '/departments': ['#818CF8', 'M12 2 2 7l10 5 10-5-10-5z|M2 17l10 5 10-5|M2 12l10 5 10-5'],
  '/email-setup': ['#3B82F6', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z|M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94'],
  '/settings': ['#94A3B8', 'M4 21v-7|M4 10V3|M12 21v-9|M12 8V3|M20 21v-5|M20 12V3|M1 14h6|M9 8h6|M17 16h6'],
  '/reports/overview': ['#6366F1', 'M21.21 15.89A10 10 0 1 1 8 2.83|M22 12A10 10 0 0 0 12 2v10z'],
  '/reports/shipments': [
    '#38BDF8',
    'M9 2h6v4H9z|M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2|M9 12h6|M9 16h6',
  ],
  '/reports/steps': ['#14B8A6', 'M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16z|M12 10v4l2 2|M10 2h4'],
  '/reports/overdue': [
    '#EF4444',
    'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z|M12 9v4|M12 17h.01',
  ],
  '/reports/forwarders': ['#0EA5E9', 'M12 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6z|M12 22V8|M5 12H2a10 10 0 0 0 20 0h-3'],
  '/reports/tools': ['#A855F7', 'M3 3v18h18|M8 17v-5|M13 17V8|M18 17v-9'],
  '/admin': ['#6366F1', 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'],
  '/admin/master-data': [
    '#A855F7',
    'M12 2c4.97 0 9 1.34 9 3s-4.03 3-9 3-9-1.34-9-3 4.03-3 9-3z|M21 12c0 1.66-4 3-9 3s-9-1.34-9-3|M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5',
  ],
  '/admin/locations': ['#F43F5E', 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z|M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],
  '/admin/items': [
    '#D97706',
    'M16.5 9.4 7.5 4.21|M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z|M3.27 6.96 12 12.01l8.73-5.05|M12 22.08V12',
  ],
  '/admin/change-log': ['#94A3B8', 'M3 12a9 9 0 1 0 3-6.7L3 8|M3 3v5h5|M12 7v5l4 2'],
  '/admin/tools': [
    '#A8A29E',
    'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
  ],
  '/admin/integrations': ['#06B6D4', 'M12 22v-5|M9 8V2|M15 8V2|M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z'],
  '/platform/organizations': [
    '#A855F7',
    'M3 21h18|M5 21V7l8-4v18|M19 21V11l-6-4|M9 9v.01|M9 12v.01|M9 15v.01|M9 18v.01',
  ],
  '/admin/access': ['#EC4899', 'M7.5 21a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11z|M21 2l-9.6 9.6|M15.5 7.5l3 3L22 7l-3-3'],
  '/platform/website': [
    '#3B82F6',
    'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z|M2 12h20|M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
  ],
  '/platform/learning': [
    '#D946EF',
    'M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z|M5 3v4|M3 5h4|M19 17v4|M17 19h4',
  ],
  '/platform/learning/legal': [
    '#EAB308',
    'M16 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1z|M2 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1z|M7 21h10|M12 3v18|M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2',
  ],
}
function NavIcon({
  href,
  glyph,
  active,
  fallback,
  fs,
}: {
  href: string
  glyph: string
  active: boolean
  fallback: string
  fs: number
}) {
  const d = NAV_ICONS[href]
  const c = d ? d[0] : fallback
  if (!d)
    return (
      <span
        aria-hidden="true"
        style={{ fontSize: fs, color: c, opacity: active ? 1 : 0.85, width: 22, textAlign: 'center', flexShrink: 0 }}
      >
        {glyph}
      </span>
    )
  return (
    <span
      aria-hidden="true"
      translate="no"
      style={{
        width: 22,
        height: 22,
        borderRadius: 6,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        color: c,
        background: active ? c + '33' : c + '1A',
        boxShadow: active ? '0 0 0 1px ' + c + '66' : 'none',
        transition: 'background .15s',
      }}
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {d[1].split('|').map((p, i) => (
          <path key={i} d={p} />
        ))}
      </svg>
    </span>
  )
}

type Role =
  'logistics_director' | 'super_admin' | 'portal_admin' | 'logistics_manager' | 'stakeholder_admin' | 'stakeholder_user'
type NavItem = { href: string; label: string; icon: string; roles: Role[] }
const ALL: Role[] = ['super_admin', 'portal_admin', 'logistics_manager', 'stakeholder_admin', 'stakeholder_user']
const ADMINS: Role[] = ['super_admin', 'portal_admin']
/** Process builder pages: Portal Super Admin and Portal Admins only (also while acting as a client's
 *  Logistics Manager), never Portal Clients, their users or Logistics Directors (owner rule 21 Dec 2026). */
const PROCESS_BUILDER = ['/templates', '/assignments', '/admin/process-map']
const MANAGERS: Role[] = ['super_admin', 'portal_admin', 'logistics_manager']

const platformItems: NavItem[] = [
  { href: '/platform/menu', label: 'MENU LAYOUT', icon: '☰', roles: ['super_admin'] },
  { href: '/platform/organizations', label: 'ORGANIZATIONS', icon: '⬢', roles: ADMINS },
  { href: '/admin/access', label: 'USERS & LOGINS', icon: '◈', roles: ADMINS },
  { href: '/admin/sessions', label: 'SESSIONS', icon: '◷', roles: ADMINS },
  { href: '/admin/settings', label: 'SUPER ADMIN SETTINGS', icon: '⚙', roles: ['super_admin'] },
  { href: '/lm-ld', label: 'LD/LM MANAGEMENT', icon: '◆', roles: ADMINS },
  { href: '/admin/integrations', label: 'API INTEGRATIONS', icon: '⇌', roles: ADMINS },
  { href: '/platform/website', label: 'WEBSITE', icon: '◩', roles: ['super_admin'] },
  { href: '/admin/translations', label: 'TRANSLATION AUDIT', icon: '文', roles: ['super_admin'] },
  { href: '/platform/learning', label: 'AI LOGISTICS MANAGER', icon: '◬', roles: ['super_admin'] },
  { href: '/platform/learning/legal', label: 'AI · LEGAL & REGULATORY', icon: '⚖', roles: ['super_admin'] },
]

const navItems: NavItem[] = [
  {
    href: '/documentation',
    label: 'DOCUMENTATION',
    icon: '▤',
    roles: [
      'super_admin',
      'portal_admin',
      'logistics_director',
      'logistics_manager',
      'stakeholder_admin',
      'stakeholder_user',
    ],
  },
  { href: '/inbox/personal', label: 'CORPORATE PERSONAL INBOX', icon: '✉', roles: ALL },
  { href: '/inbox/shared', label: 'CORPORATE SHARED INBOX', icon: '✉', roles: ALL },
  { href: '/whatsapp', label: 'WHATSAPP', icon: '✆', roles: ALL },
  { href: '/dashboard', label: 'DASHBOARD', icon: '◈', roles: MANAGERS },
  { href: '/shipments', label: 'SHIPMENTS', icon: '◧', roles: MANAGERS },
  { href: '/orders/purchase', label: 'PURCHASE ORDERS', icon: '⇲', roles: ALL },
  { href: '/orders/sales', label: 'SALES ORDERS', icon: '⇱', roles: ALL },
  { href: '/portal', label: 'MY PORTAL', icon: '◉', roles: ALL },
  { href: '/my-map', label: 'MY MAP', icon: '◎', roles: ALL },
  { href: '/templates', label: 'PROCESSES', icon: '◫', roles: ADMINS },
  { href: '/assignments', label: 'STEP ASSIGNMENT', icon: '⇄', roles: ADMINS },
  {
    href: '/truck-route',
    label: 'TRUCK ROUTE',
    icon: '⛟',
    roles: ['super_admin', 'portal_admin', 'logistics_manager', 'stakeholder_user'],
  },
  {
    href: '/customs',
    label: 'CUSTOMS',
    icon: '⛨',
    roles: ['super_admin', 'portal_admin', 'logistics_manager', 'stakeholder_user'],
  },
  {
    href: '/customs/custody',
    label: 'CUSTODY & DUTY RECOVERY',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  { href: '/stakeholders', label: 'PARTNERS', icon: '◍', roles: ALL },
  { href: '/partner-data', label: 'MY DATA AT CUSTOMERS', icon: '⌂', roles: ['stakeholder_admin'] },
  {
    href: '/organisation',
    label: 'ORGANISATION',
    icon: '⊞',
    roles: ['super_admin', 'portal_admin', 'logistics_manager', 'stakeholder_admin'],
  },
  {
    href: '/departments',
    label: 'DEPARTMENTS',
    icon: '▤',
    roles: ['super_admin', 'portal_admin', 'logistics_manager', 'stakeholder_admin'],
  },
  { href: '/email-setup', label: 'EMAIL SETUP', icon: '⚙', roles: ALL },
  { href: '/profile', label: 'MY PROFILE', icon: '◐', roles: ALL },
  { href: '/settings', label: 'SETTINGS', icon: '◎', roles: MANAGERS },
  { href: '/document-settings', label: 'DOCUMENT SETTINGS', icon: '▤', roles: ['logistics_manager'] },
]

const reportItems: NavItem[] = [
  { href: '/reports/overview', label: 'OVERVIEW', icon: '◈', roles: MANAGERS },
  { href: '/reports/shipments', label: 'SHIPMENT REGISTER', icon: '◧', roles: MANAGERS },
  { href: '/reports/steps', label: 'STEP PERFORMANCE', icon: '⏱', roles: MANAGERS },
  { href: '/reports/overdue', label: 'OVERDUE NOW', icon: '⚠', roles: MANAGERS },
  { href: '/reports/forwarders', label: 'FORWARDERS & RATES', icon: '⚓', roles: MANAGERS },
  { href: '/reports/tools', label: 'TOOL RESULTS', icon: '◎', roles: MANAGERS },
]

const adminItems: NavItem[] = [
  { href: '/admin', label: 'OVERVIEW', icon: '⬡', roles: MANAGERS },
  { href: '/admin/process-map', label: 'PROCESS MAP', icon: '⬣', roles: ADMINS },
  { href: '/admin/master-data', label: 'MASTER DATA', icon: '⬤', roles: ['super_admin'] },
  { href: '/admin/locations', label: 'LOCATIONS', icon: '◫', roles: MANAGERS },
  { href: '/admin/items', label: 'ITEMS', icon: '◧', roles: MANAGERS },
  { href: '/admin/change-log', label: 'CHANGE LOG', icon: '◉', roles: ['super_admin'] },
  { href: '/admin/tools', label: 'TOOLS', icon: '◎', roles: ['super_admin'] },
  { href: '/admin/integrations', label: 'API INTEGRATIONS', icon: '⇌', roles: ADMINS },
]

/** The menu, grouped. Top items stay loose; every group opens and closes with a + / − box. */
type Group = { key: string; label: string; color: string; items: NavItem[] }
const byHref = (list: NavItem[], ...hrefs: string[]) => hrefs.flatMap(h => list.filter(i => i.href === h))
const TOP: NavItem[] = byHref(
  navItems,
  '/inbox/personal',
  '/inbox/shared',
  '/whatsapp',
  '/dashboard',
  '/my-map',
  '/portal',
  '/documentation',
)
const GROUPS: Group[] = [
  {
    key: 'director',
    label: 'DIRECTOR',
    color: '#EAB308',
    items: [
      { href: '/director', label: 'MY ORGANIZATIONS', icon: '◆', roles: ['logistics_director'] },
      { href: '/lm-ld', label: 'LD/LM MANAGEMENT', icon: '◈', roles: ['logistics_director'] },
      { href: '/my-map', label: 'MY MAP', icon: '◎', roles: ['logistics_director'] },
    ],
  },
  { key: 'platform', label: 'PLATFORM', color: '#A855F7', items: platformItems },
  {
    key: 'operations',
    label: 'OPERATIONS',
    color: '#38BDF8',
    items: [
      ...byHref(navItems, '/shipments', '/templates', '/assignments', '/customs', '/customs/custody', '/truck-route'),
      ...byHref(adminItems, '/admin/process-map'),
    ],
  },
  { key: 'reports', label: 'REPORTS', color: '#22C55E', items: reportItems },
  {
    key: 'data',
    label: 'MY ORGANIZATION DATA',
    color: '#6366F1',
    items: [
      ...byHref(navItems, '/orders/purchase', '/orders/sales', '/organisation', '/stakeholders', '/partner-data'),
      ...byHref(adminItems, '/admin', '/admin/master-data', '/admin/locations', '/admin/items'),
    ],
  },
  {
    key: 'settings',
    label: 'SETTINGS',
    color: '#6366F1',
    items: [
      ...byHref(navItems, '/email-setup', '/settings', '/document-settings'),
      ...byHref(adminItems, '/admin/change-log', '/admin/tools'),
    ],
  },
]
const isActive = (path: string, href: string) =>
  path === href || (href !== '/dashboard' && href !== '/admin' && path.startsWith(href + '/'))

const ROLE_LABEL: Record<Role, string> = {
  logistics_director: 'LOGISTICS DIRECTOR',
  super_admin: 'SUPER ADMIN',
  portal_admin: 'PORTAL ADMIN',
  logistics_manager: 'LOGISTICS MANAGER',
  stakeholder_admin: 'EXTERNAL ADMIN',
  stakeholder_user: 'INTERNAL USER',
}
const ROLE_COLOR: Record<Role, string> = {
  logistics_director: '#EAB308',
  super_admin: '#A855F7',
  portal_admin: '#38BDF8',
  logistics_manager: '#22C55E',
  stakeholder_admin: '#F97316',
  stakeholder_user: '#FBBF24',
}

export interface SidebarMe {
  full_name: string
  username: string | null
  company_name: string
  portal_role: Role | null
  isPlatformAdmin: boolean
  canBuildProcesses: boolean
}

const modules = [
  { code: 'FOU', label: 'Foreign Outbound', color: '#38BDF8' },
  { code: 'FIN', label: 'Foreign Inbound', color: '#A855F7' },
  { code: 'LOU', label: 'Local Outbound', color: '#22C55E' },
  { code: 'LIN', label: 'Local Inbound', color: '#F97316' },
]

export default function Sidebar({ me }: { me: SidebarMe }) {
  const path = usePathname()
  const t = useT()
  const role: Role = me.portal_role || 'stakeholder_user'
  const customsOn = useCustomsOn()
  const features = useFeatures()
  useModuleBadgeSplit()
  useAppearance()
  const can = (i: NavItem) =>
    (PROCESS_BUILDER.includes(i.href) ? me.canBuildProcesses : i.roles.includes(role)) &&
    (!i.href.startsWith('/customs') || customsOn) &&
    featureAllows(i.href, features)
  const navVisible = navItems.filter(can)
  const topVisible = TOP.filter(can)
  const groupsVisible = GROUPS.map(g => ({
    ...g,
    label: g.key === 'data' && (role === 'super_admin' || role === 'portal_admin') ? 'ALL ORGANIZATIONS DATA' : g.label,
    items: g.items.filter(can),
  })).filter(g => g.items.length > 0)
  const navLayout = useNavLayout()
  const navTree = navLayout ? buildTree(navLayout, topVisible, groupsVisible, GROUPS) : null
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})
  const toggleGroup = (k: string, now: boolean) => {
    const next = { ...openGroups, [k]: !now }
    setOpenGroups(next)
    try {
      localStorage.setItem('byk-side-groups', JSON.stringify(next))
    } catch {}
  }
  const adminVisible = adminItems.filter(can)
  const platformVisible = platformItems.filter(can)

  // Pinned = always open and pushes the page. Unpinned = slim icon rail that opens over the page on hover.
  const [pinned, setPinned] = useState(true)
  const [hover, setHover] = useState(false)
  useEffect(() => {
    try {
      if (localStorage.getItem('byk-sidebar-pinned') === '0') setPinned(false)
    } catch {}
  }, [])
  const togglePin = () => {
    const next = !pinned
    setPinned(next)
    setHover(false)
    try {
      localStorage.setItem('byk-sidebar-pinned', next ? '1' : '0')
    } catch {}
  }
  // Phones: the menu slides in from a compact top bar
  const [mobile, setMobile] = useState(false)
  const [menu, setMenu] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)')
    const on = () => setMobile(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  useEffect(() => {
    setMenu(false)
  }, [path])
  useEffect(() => {
    if (!menu) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false)
    }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [menu])
  const open = pinned || hover || mobile
  const W = 293,
    RAIL = 56

  const link = (
    item: NavItem,
    active: boolean,
    color: string,
    rgba: string,
    pad: string,
    fs: number,
    dim = false,
    nested = false,
  ) => (
    <Link
      key={item.href + color}
      href={item.href}
      title={open ? undefined : t(item.label)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: open ? pad : '9px 0',
        paddingLeft: open && nested ? 38 : undefined,
        justifyContent: open ? 'flex-start' : 'center',
        position: 'relative',
        textDecoration: 'none',
        color: active ? color : 'var(--byk-sub)',
        background: active ? rgba : 'transparent',
        borderLeft: active ? `2px solid ${color}` : '2px solid transparent',
        fontFamily: "'Poppins',sans-serif",
        fontWeight: 600,
        fontSize: 13,
        letterSpacing: '0.03em',
        whiteSpace: 'nowrap',
        opacity: dim && !active ? 0.7 : 1,
        transition: 'background .15s, color .15s',
      }}
    >
      <NavIcon href={item.href} glyph={item.icon} active={active} fallback={color} fs={fs} />
      {open && t(item.label)}
    </Link>
  )

  const allItems = [...platformVisible, ...navVisible, ...adminVisible]
  const current = allItems
    .filter(i => path === i.href || path.startsWith(i.href + '/'))
    .sort((a, b) => b.href.length - a.href.length)[0]

  return (
    <div
      className="byk-side-wrap"
      style={{
        width: pinned ? W : RAIL,
        flexShrink: 0,
        transition: 'width .18s ease',
        position: 'relative',
        zIndex: (!pinned && hover) || menu ? 60 : 40,
      }}
    >
      {/* Phone top bar */}
      <header className="byk-topbar">
        <button
          type="button"
          onClick={() => setMenu(true)}
          aria-label="Open menu"
          aria-expanded={menu}
          aria-controls="byk-side"
          style={{
            width: 48,
            height: 48,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'transparent',
            border: 'none',
            color: 'var(--byk-text)',
            cursor: 'pointer',
          }}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M3 6h18M3 12h18M3 18h18" />
          </svg>
        </button>
        <Link
          href="/home"
          aria-label="ByKONSOL home"
          style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}
        >
          <BykMark size={28} />
        </Link>
        <div
          style={{
            flex: 1,
            minWidth: 0,
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 700,
            fontSize: 14,
            letterSpacing: '0.03em',
            color: 'var(--byk-text)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {current?.label ? t(current.label) : 'KONSOL'}
        </div>
        <AppRefresh compact />
        <span className="byk-tb-opt">
          <LanguageSwitch compact />
        </span>
        <span className="byk-tb-opt">
          <ThemeToggle />
        </span>
      </header>
      <div className={`byk-scrim${menu ? ' is-open' : ''}`} onClick={() => setMenu(false)} aria-hidden="true" />
      <aside
        id="byk-side"
        className={`byk-side${menu ? ' is-open' : ''}`}
        aria-label="Main menu"
        onMouseEnter={() => {
          if (!pinned) setHover(true)
        }}
        onMouseLeave={() => setHover(false)}
        style={{
          position: 'sticky',
          top: 0,
          height: '100vh',
          width: open ? W : RAIL,
          background: 'var(--byk-surface)',
          borderRight: '1px solid var(--byk-border)',
          display: 'flex',
          flexDirection: 'column',
          overflowX: 'hidden',
          overflowY: 'hidden',
          transition: 'width .18s ease',
          boxShadow: !pinned && hover ? '8px 0 24px rgba(0,0,0,0.25)' : 'none',
        }}
      >
        {/* Brand + pin */}
        <div
          style={{
            padding: open ? '20px 12px 20px 16px' : '20px 0',
            borderBottom: '1px solid var(--byk-border)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            justifyContent: open ? 'flex-start' : 'center',
          }}
        >
          <BykMark size={open ? 36 : 30} />
          {open && (
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontFamily: 'Orbitron,sans-serif',
                  fontWeight: 900,
                  fontSize: 16,
                  color: 'var(--byk-text)',
                  letterSpacing: '0.08em',
                }}
                translate="no"
              >
                KONSOL
              </div>
              <div
                style={{
                  fontFamily: "'Poppins',sans-serif",
                  fontSize: 10,
                  color: 'var(--byk-dim)',
                  letterSpacing: '0.02em',
                  marginTop: 1,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {t('Logistics orchestration')}
              </div>
              <CacheSize />
            </div>
          )}
          {mobile && (
            <button
              type="button"
              onClick={() => setMenu(false)}
              aria-label="Close menu"
              style={{
                marginLeft: 'auto',
                width: 44,
                height: 44,
                background: 'transparent',
                border: 'none',
                color: 'var(--byk-sub)',
                fontSize: 22,
                cursor: 'pointer',
              }}
            >
              ×
            </button>
          )}
          {open && !mobile && (
            <button
              type="button"
              className="byk-side-pin"
              onClick={togglePin}
              title={pinned ? 'Unpin — collapse to icons, open on hover' : 'Pin the sidebar open'}
              aria-pressed={pinned}
              style={{
                alignSelf: 'flex-start',
                background: pinned ? 'rgba(56,189,248,0.1)' : 'transparent',
                border: `1px solid ${pinned ? '#38BDF8' : 'var(--byk-muted)'}`,
                color: pinned ? '#38BDF8' : 'var(--byk-sub)',
                borderRadius: 4,
                cursor: 'pointer',
                fontFamily: "'Poppins',sans-serif",
                fontSize: 13,
                lineHeight: 1,
                padding: '3px 5px',
                flexShrink: 0,
              }}
            >
              {pinned ? '◧' : '◨'}
            </button>
          )}
        </div>

        {/* Gradient accent bar */}
        <div style={{ height: 2, background: 'linear-gradient(90deg,#38BDF8,#6366F1,#A855F7)', flexShrink: 0 }} />

        {/* Module badges */}
        {open && (
          <div
            style={{
              padding: '12px 16px',
              borderBottom: '1px solid var(--byk-border)',
              display: 'flex',
              gap: 6,
              flexWrap: 'wrap',
            }}
          >
            {modules.map(m => (
              <span
                key={m.code}
                style={{
                  fontFamily: "'Poppins',sans-serif",
                  fontSize: 12,
                  color: m.color,
                  border: `1px solid ${m.color}33`,
                  borderRadius: 4,
                  padding: '2px 6px',
                  background: `${m.color}10`,
                }}
              >
                {m.code}
              </span>
            ))}
          </div>
        )}

        {/* Nav: loose top items, then groups that open and close */}
        <nav style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: '8px 0' }}>
          {navTree ? (
            <NavTree
              tree={navTree}
              path={path}
              open={open}
              link={link}
              PlusBox={PlusBox}
              t={t}
              isActive={isActive}
              openGroups={openGroups}
              toggleGroup={toggleGroup}
            />
          ) : (
            <>
              {topVisible.map(item =>
                link(item, isActive(path, item.href), '#38BDF8', 'rgba(56,189,248,0.08)', '9px 16px', 14),
              )}
              {groupsVisible.map(g => {
                const hasActive = g.items.some(i => isActive(path, i.href))
                const isOpen = !open || hasActive || (openGroups[g.key] ?? false)
                const rgba =
                  g.color === '#A855F7'
                    ? 'rgba(168,85,247,0.08)'
                    : g.color === '#6366F1'
                      ? 'rgba(99,102,241,0.08)'
                      : 'rgba(56,189,248,0.08)'
                return (
                  <div key={g.key} style={{ marginTop: open ? 4 : 0 }}>
                    {open ? (
                      <button
                        type="button"
                        onClick={() => !hasActive && toggleGroup(g.key, isOpen)}
                        aria-expanded={isOpen}
                        title={hasActive ? 'The page you are on is in this group' : isOpen ? 'Collapse' : 'Expand'}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 16px',
                          background: 'transparent',
                          border: 'none',
                          cursor: hasActive ? 'default' : 'pointer',
                          color: hasActive ? g.color : 'var(--byk-sub)',
                          textAlign: 'left',
                          fontFamily: "'Poppins',sans-serif",
                          fontWeight: 700,
                          fontSize: 12,
                          letterSpacing: '0.03em',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <PlusBox open={isOpen} color={hasActive ? g.color : 'var(--byk-dim2)'} size={14} />
                        <span style={{ flex: 1 }}>{t(g.label)}</span>
                        {!isOpen && (
                          <span style={{ fontWeight: 500, fontSize: 11, color: 'var(--byk-dim2)' }}>
                            {g.items.length}
                          </span>
                        )}
                      </button>
                    ) : (
                      <div style={{ height: 1, background: 'var(--byk-border)', margin: '8px 12px' }} />
                    )}
                    {isOpen && (
                      <div style={{ position: 'relative' }}>
                        {open && (
                          <div
                            aria-hidden="true"
                            style={{
                              position: 'absolute',
                              left: 22,
                              top: 2,
                              bottom: 6,
                              width: 1,
                              background: 'var(--byk-border)',
                            }}
                          />
                        )}
                        {g.items.map(item =>
                          link(item, isActive(path, item.href), g.color, rgba, '7px 16px', 12, false, true),
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </>
          )}
        </nav>

        {/* Footer: who is signed in */}
        <div
          style={{
            flexShrink: 0,
            background: 'var(--byk-surface)',
            padding: open ? '12px 16px' : '12px 0',
            borderTop: '1px solid var(--byk-border)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: open ? 'stretch' : 'center',
            gap: open ? 0 : 10,
          }}
        >
          {open ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontFamily: "'Poppins',sans-serif",
                    fontWeight: 600,
                    fontSize: 13,
                    color: 'var(--byk-text)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {me.full_name}
                </div>
                <Link
                  href="/profile"
                  title="My profile"
                  style={{
                    flexShrink: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    border: '1px solid #38BDF8',
                    borderRadius: 6,
                    padding: '2px 7px',
                    color: '#38BDF8',
                    fontFamily: "'Poppins',sans-serif",
                    fontSize: 10.5,
                    fontWeight: 600,
                    letterSpacing: '0.03em',
                    textDecoration: 'none',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
                  </svg>
                  {t('MY PROFILE')}
                </Link>
              </div>
              <div
                style={{
                  fontFamily: "'Poppins',sans-serif",
                  fontSize: 12,
                  color: 'var(--byk-dim2)',
                  marginTop: 2,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {me.company_name}
              </div>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: 8,
                  gap: 6,
                }}
              >
                <span
                  style={{
                    fontFamily: "'Poppins',sans-serif",
                    fontSize: 11,
                    color: ROLE_COLOR[role],
                    border: `1px solid ${ROLE_COLOR[role]}44`,
                    borderRadius: 3,
                    padding: '2px 6px',
                    letterSpacing: '0.03em',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {t(ROLE_LABEL[role])}
                </span>
                <SocialLinks />
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 10 }}>
                <ThemeToggle />
                <LanguageSwitch compact />
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 10,
                  paddingTop: 10,
                  borderTop: '1px solid var(--byk-border)',
                }}
              >
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <ActAsButton />
                  <UpgradeButton />
                </span>
                <form action="/auth/signout" method="post" style={{ marginLeft: 'auto' }}>
                  <button
                    type="submit"
                    style={{
                      background: 'transparent',
                      border: '1px solid var(--byk-dim2)',
                      borderRadius: 6,
                      padding: '4px 10px',
                      whiteSpace: 'nowrap',
                      color: 'var(--byk-dim2)',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 12,
                      cursor: 'pointer',
                      letterSpacing: '0.03em',
                    }}
                  >
                    {t('SIGN OUT')}
                  </button>
                </form>
              </div>
            </>
          ) : (
            <>
              <Link href="/profile" title="My profile" style={{ textDecoration: 'none' }}>
                <div
                  title={`${me.full_name} · ${ROLE_LABEL[role]}`}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    border: `1px solid ${ROLE_COLOR[role]}`,
                    color: ROLE_COLOR[role],
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: "'Poppins',sans-serif",
                    fontWeight: 700,
                    fontSize: 13,
                  }}
                >
                  {me.full_name
                    .split(' ')
                    .map(w => w[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()}
                </div>
              </Link>
              <form
                action="/auth/signout"
                method="post"
                style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}
              >
                <ActAsButton compact />
                <UpgradeButton compact />
                <button
                  type="submit"
                  title="Sign out"
                  style={{
                    background: 'transparent',
                    border: '1px solid var(--byk-dim2)',
                    borderRadius: 6,
                    padding: '2px 6px',
                    color: 'var(--byk-dim2)',
                    fontSize: 14,
                    cursor: 'pointer',
                  }}
                >
                  ⏻
                </button>
              </form>
            </>
          )}
        </div>
      </aside>
    </div>
  )
}

/** Every menu entry and built-in group, for the MENU LAYOUT editor. */
export const NAV_CATALOG = () => ({ top: TOP, groups: GROUPS })
