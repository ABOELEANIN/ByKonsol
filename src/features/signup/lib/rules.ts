// Rules shared by the registration and password screens and their API routes.
import type { FormCountry } from './phone'

const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/

export const isEmail = (v: string) => v.length <= 200 && EMAIL.test(v)
/** Username logins use an internal address that no mailbox stands behind */
export const isPortalAddress = (v: string) => /@portal\.bykonsol\.com$/i.test(v.trim())

/** Problem with a password someone chooses for themselves, or null */
export function newPasswordProblem(a: string, b: string): string | null {
  if (a.length < 8 || !/\p{L}/u.test(a) || !/[0-9]/.test(a))
    return 'Use at least 8 characters, with letters and numbers'
  if (a !== b) return 'The two passwords do not match'
  return null
}

/** The functions a person can ask for; the Portal Super Admin still assigns the role */
export const FUNCTIONS: ['LD' | 'LM', string, string][] = [
  ['LD', 'Logistics Director (multi organization)', 'You register several organizations and manage them together'],
  ['LM', 'Logistics Manager (single organization)', 'You register and manage one organization'],
]
export const MAX_ORGS = 20

export interface PersonForm {
  full_name: string
  phone: string
  phone_country: string
  requested_role: '' | 'LD' | 'LM'
}
export interface OrgForm {
  organization_name: string
  organization_name_local: string
  country_code: string
  tax_id: string
  city: string
  address: string
  website: string
}
export const EMPTY_ORG: OrgForm = {
  organization_name: '',
  organization_name_local: '',
  country_code: '',
  tax_id: '',
  city: '',
  address: '',
  website: '',
}

/** What is wrong with one organization, or null */
function orgProblem(o: OrgForm, countries: FormCountry[]): string | null {
  if (o.organization_name.trim().length < 2) return 'Enter the organization name'
  if (!o.country_code) return 'Choose the country'
  const c = countries.find(x => x.code === o.country_code)
  return !o.tax_id.trim() && !c?.no_tax ? 'Enter the organization Tax ID' : null
}

/** What stops a step of the onboarding, or null; org = which organization it is about */
export function stepProblem(
  step: number,
  f: PersonForm,
  orgs: OrgForm[],
  countries: FormCountry[],
): { text: string; org?: number } | null {
  if (f.full_name.trim().length < 3) return { text: 'Enter your full name' }
  if (!f.phone_country) return { text: 'Choose the dial prefix of your country' }
  if (!f.phone.trim()) return { text: 'Enter your phone number' }
  if (!f.requested_role) return { text: 'Choose your function' }
  if (step < 1) return null
  const seen = new Set<string>()
  for (const [org, o] of orgs.entries()) {
    const text = orgProblem(o, countries)
    if (text) return { text, org }
    const key = `${o.country_code} ${o.tax_id.replace(/[^A-Za-z0-9]/g, '').toUpperCase() || o.organization_name.trim().toLowerCase()}`
    if (seen.has(key)) return { text: 'The same organization is listed twice', org }
    seen.add(key)
  }
  return null
}

/** The modules an organization can ask for, in the groups the form shows; the codes public.fn_signup_save accepts */
export const MODULE_GROUPS: { title: string; modules: [string, string][] }[] = [
  {
    title: 'Operations Modules',
    modules: [
      ['FIN', 'Foreign Inbound'],
      ['FOU', 'Foreign Outbound'],
      ['LIN', 'Local Inbound'],
      ['LOU', 'Local Outbound'],
      ['WMS', 'Warehouse Management'],
    ],
  },
  {
    title: 'Compliance Modules',
    modules: [
      ['CST', 'Customs'],
      ['LCM', 'Landed Cost Management'],
      ['EDF', 'Export Development Fund Management'],
      ['QIZ', 'Qualifying Industrial Zone Management'],
      ['COO', 'Certificate of Origin Management'],
      ['DRW', 'Drawback Management'],
      ['TAD', 'Temporary Admission Management'],
      ['FZN', 'Free Zone Management'],
      ['EZN', 'Economic Zone Management'],
      ['TMP', 'Temporary Import Management'],
      ['IDA', 'Industrial Development Authority'],
      ['ICA', 'Industrial Control Authority'],
    ],
  },
]
