// The SESSIONS screen: who is shown, the totals, and the words for a device, a role and a reason. No React.
import { roleLabel } from '@/shared/lib/roleLabel'

export interface OpenSession {
  session_id: string
  device: 'mobile' | 'browser'
  user_agent: string | null
  ip: string | null
  started_at: string
  last_seen: string
}
export interface SessionUser {
  user_id: string
  full_name: string | null
  username: string | null
  email: string | null
  portal_role: string | null
  company: string | null
  mobile: number
  browser: number
  signins: number
  last_seen: string | null
  kicks_7d: number
  sessions: OpenSession[]
}
export interface SignOut {
  user_id: string
  full_name: string | null
  device: string
  reason: string
  signal: string | null
  started_at: string
  ended_at: string
}
export interface SessionLimits {
  enabled: boolean
  max_mobile: number
  max_browser: number
  idle_minutes: number
  bot_check: boolean
  bot_exempt_super: boolean
}

export const roleWord = (role: string | null) => (role ? roleLabel(role).toUpperCase() : '—')

const WHY: Record<string, string> = {
  limit: 'TOO MANY SESSIONS',
  bot: 'AUTOMATION DETECTED',
  admin: 'ENDED BY AN ADMIN',
}
export const reasonWord = (reason: string) => WHY[reason] || reason.toUpperCase()

/** How long ago, in the largest unit that fits. */
export const ago = (s: string | null) => {
  if (!s) return '—'
  const m = Math.max(0, Math.round((Date.now() - new Date(s).getTime()) / 60000))
  return m < 1 ? 'NOW' : m < 60 ? `${m} MIN` : m < 1440 ? `${Math.round(m / 60)} H` : `${Math.round(m / 1440)} D`
}

const firstOf = (pairs: [RegExp, string][], text: string) => pairs.find(([re]) => re.test(text))?.[1] || ''
const SYSTEMS: [RegExp, string][] = [
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/Linux/, 'Linux'],
]
// Edge and Opera also say Chrome, and Chrome also says Safari: the order matters
const BROWSERS: [RegExp, string][] = [
  [/Edg\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/Chrome\//, 'Chrome'],
  [/Firefox\//, 'Firefox'],
  [/Safari\//, 'Safari'],
]
/** The browser and the system that a sign-in names itself with, or the start of its own text. */
export const browserName = (ua: string | null) =>
  [firstOf(BROWSERS, ua || ''), firstOf(SYSTEMS, ua || '')].filter(Boolean).join(' · ') || ua?.slice(0, 40) || '—'

export const openCount = (u: Pick<SessionUser, 'mobile' | 'browser'>) => u.mobile + u.browser

export function shownUsers(users: SessionUser[], words: string, onlyOpen: boolean) {
  const q = words.trim().toLowerCase()
  return users.filter(
    u =>
      (!onlyOpen || openCount(u) > 0) &&
      (!q || [u.full_name, u.username, u.email, u.company].some(v => (v || '').toLowerCase().includes(q))),
  )
}

export const totalsOf = (users: SessionUser[]) => ({
  users: users.filter(u => openCount(u) > 0).length,
  mobile: users.reduce((n, u) => n + u.mobile, 0),
  browser: users.reduce((n, u) => n + u.browser, 0),
})
