// MY PROFILE: what the page shows about a person, and when a new password is good enough. No React.
export interface Profile {
  id: string
  full_name: string | null
  username: string | null
  email: string | null
  phone: string | null
  portal_role: string | null
  company: string | null
  department: string | null
  member_since: string | null
  must_change_password: boolean
  last_sign_in: string | null
  password_changed: string | null
  open_sessions: number
  two_step: boolean
  acting: boolean
}
const ROLE: Record<string, [string, string]> = {
  super_admin: ['SUPER ADMIN', '#8844F5'],
  portal_admin: ['PORTAL ADMIN', '#129AF1'],
  logistics_director: ['LOGISTICS DIRECTOR', '#14B8A6'],
  logistics_manager: ['LOGISTICS MANAGER', '#22C55E'],
  stakeholder_admin: ['EXTERNAL ADMIN', '#F97316'],
  stakeholder_user: ['INTERNAL USER', '#FBBF24'],
}
/** The name and colour of a role; a role that is not known shows its code. */
export const roleBadge = (role: string | null): [string, string] | null =>
  role ? ROLE[role] || [role.toUpperCase(), 'var(--byk-sub)'] : null

/** The first letters of the first two names. */
export const initialsOf = (name: string | null) =>
  (name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .map(w => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

function strength(p: string) {
  let s = 0
  if (p.length >= 8) s++
  if (p.length >= 12) s++
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++
  if (/[0-9]/.test(p)) s++
  if (/[^A-Za-z0-9]/.test(p)) s++
  return Math.min(4, s)
}
const STRENGTH: [string, string][] = [
  ['Too weak', '#EF4444'],
  ['Weak', '#F97316'],
  ['Fair', '#FBBF24'],
  ['Good', '#22C55E'],
  ['Strong', '#16A34A'],
]

/** How strong a password looks: a word and its colour, and how far the bar goes in percent. */
export function strengthOf(password: string) {
  const s = strength(password)
  return { word: STRENGTH[s][0], color: STRENGTH[s][1], percent: (s + 1) * 20 }
}

/** What is wrong with the three fields, or '' when the password can be changed. */
export function passwordProblem(current: string, next: string, again: string): string {
  if (!current) return 'Enter your current password'
  if (next.length < 8 || !/[A-Za-z]/.test(next) || !/[0-9]/.test(next))
    return 'New password needs at least 8 characters, with letters and numbers'
  if (next !== again) return 'The two new passwords are not the same'
  return next === current ? 'New password must be different from the current one' : ''
}
