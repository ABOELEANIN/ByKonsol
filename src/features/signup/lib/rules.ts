// Rules shared by the registration and password screens and their API routes.
import { MODULE_GROUPS as GROUPS, needsCustoms } from '@/shared/lib/moduleGroups'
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
  /** core.operating_regime, asked of companies in Egypt */
  operating_regime: string
  zone_name: string
  zone_licence_no: string
  /** core.org_type: the main business */
  org_type: string
  /** core.legal_structure, for a company in Egypt; another one is typed */
  legal_structure: string
  legal_structure_other: string
  /** Codes of core.trade_capacity with a space between them */
  trade_capacities: string
}
export const EMPTY_ORG: OrgForm = {
  organization_name: '',
  organization_name_local: '',
  country_code: '',
  tax_id: '',
  city: '',
  address: '',
  website: '',
  operating_regime: '',
  zone_name: '',
  zone_licence_no: '',
  org_type: '',
  legal_structure: '',
  legal_structure_other: '',
  trade_capacities: '',
}
/** The regimes of a company in a free zone or an economic zone: it says which one */
export const inZone = (regime: string) => ['PUFZ', 'PRFZ', 'SPZN', 'SCZN'].includes(regime)

/** What only a company in Egypt has to say */
function egyptProblem(o: OrgForm): string | null {
  if (!o.operating_regime) return 'Choose the operating regime'
  if (inZone(o.operating_regime) && !o.zone_name.trim()) return 'Enter the name of the zone'
  return o.legal_structure || o.legal_structure_other.trim() ? null : 'Choose the legal structure'
}

/** What is wrong with one organization, or null */
function orgProblem(o: OrgForm, countries: FormCountry[]): string | null {
  if (o.organization_name.trim().length < 2) return 'Enter the organization name'
  if (!o.country_code) return 'Choose the country'
  const c = countries.find(x => x.code === o.country_code)
  if (!o.tax_id.trim() && !c?.no_tax) return 'Enter the organization Tax ID'
  if (!o.org_type) return 'Choose the main business'
  return o.country_code === 'EG' ? egyptProblem(o) : null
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

const NAMES: Record<string, string> = {
  ...{ FIN: 'Foreign Inbound', FOU: 'Foreign Outbound', LIN: 'Local Inbound', LOU: 'Local Outbound' },
  ...{ WMS: 'Warehouse Management', CST: 'Customs', FNL: 'Permanent Import / Final Release' },
  ...{ TAD: 'Temporary Admission Management', DRW: 'Drawback Management', FZN: 'Free Zone Management' },
  ...{ EZN: 'Economic Zone Management', TMP: 'Temporary Release Management', BWH: 'Customs Bonded Warehouse' },
  ...{ TRN: 'Transit', EXF: 'Export Permanent', EXT: 'Export Temporary', REX: 'Re-export', RIM: 'Re-import' },
  ...{ IDA: 'Industrial Development Authority', ICA: 'Industrial Control Authority' },
  ...{ QIZ: 'Qualifying Industrial Zone Management', COO: 'Certificate of Origin Management' },
  ...{ LCM: 'Landed Cost Management', EDF: 'Export Development Fund Management' },
}
/** The modules an organization can ask for, in the four groups of the app; the codes public.fn_signup_save accepts */
export const MODULE_GROUPS = GROUPS.map(g => ({
  title: g.title,
  // the warehouse is asked for with the kinds of shipment
  modules: (g.code === 'LOG' ? [...g.modules, 'WMS'] : g.modules).map((c): [string, string] => [c, NAMES[c]]),
}))

/** How well a compliance module fits the company (public.fn_module_levels) */
export type Levels = Record<string, 'CORE' | 'CONDITIONAL' | 'OUTSIDE'>
/** What the form proposes: the modules that belong to such a company */
export const proposedOf = (levels: Levels) => COMPLIANCE.filter(c => levels[c] === 'CORE')
export const capacitiesOf = (o: OrgForm) => o.trade_capacities.split(' ').filter(Boolean)
/** One capacity more or less, in the order of the list */
export const withCapacity = (o: OrgForm, code: string, all: string[]) => {
  const now = capacitiesOf(o)
  return all.filter(c => (c === code ? !now.includes(c) : now.includes(c))).join(' ')
}

const FLOWS = ['FIN', 'FOU', 'LIN', 'LOU']
/** The modules of customs, compliance and finance */
const COMPLIANCE = GROUPS.slice(1).flatMap(g => g.modules)
/** What comes along with the chosen modules: all of them need the four kinds of shipment, the customs modules also Customs (public.module_needs) */
export const addedTo = (chosen: string[]) => {
  if (!chosen.some(c => COMPLIANCE.includes(c))) return []
  const customs = chosen.some(c => COMPLIANCE.includes(c) && needsCustoms(c))
  return [...FLOWS, ...(customs ? ['CST'] : [])].filter(c => !chosen.includes(c))
}
