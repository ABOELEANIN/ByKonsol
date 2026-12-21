// Rules shared by the registration and password screens and their API routes.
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

/** What stops a step of the onboarding, or null */
export function stepProblem(
  step: number,
  f: { full_name: string; company_name: string; country_code: string; tax_id: string },
): string | null {
  if (step >= 0 && f.full_name.trim().length < 3) return 'Enter your full name'
  if (step >= 1) {
    if (f.company_name.trim().length < 2) return 'Enter the organization name'
    if (!f.country_code) return 'Choose the country'
    if (f.tax_id.replace(/[^A-Za-z0-9]/g, '').length < 5) return 'Enter the organization Tax ID'
  }
  return null
}

/** What a company can say it works with; the codes public.fn_signup_save accepts */
export const WORK: [string, string][] = [
  ['FIN', 'Imports'],
  ['FOU', 'Exports'],
  ['LIN', 'Local inbound'],
  ['LOU', 'Local outbound'],
  ['WMS', 'Warehouse'],
  ['TAD', 'Temporary admission'],
  ['DRW', 'Drawback'],
  ['FZN', 'Free zone'],
  ['SCZ', 'Suez Canal Economic Zone'],
  ['EDF', 'Export Development Fund'],
]
