// Phone numbers and tax IDs by country. The rules come from Master Data > Countries (md.cnt); the database checks them again
// with public.fn_phone_full and public.fn_signup_tax_problem, so keep the two in step.

/** One country of the registration form, as public.fn_signup_countries returns it */
export interface FormCountry {
  code: string
  /** In the language of the person */
  name: string
  /** '+20', '+1 268' or '+1 809, +1 829' */
  dial: string | null
  /** Example mobile number after the calling code: '100 123 4567' */
  phone_format: string | null
  phone_pattern: string | null
  /** In words, in the language of the person */
  tax_format: string | null
  tax_pattern: string | null
  /** The country issues no tax numbers */
  no_tax: boolean
  flag: string | null
}

const digits = (v: string) => v.replace(/\D/g, '')
/** Arabic and Persian digits to 0-9 */
const latin = (v: string) => v.replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) & 15))

function fits(pattern: string, v: string) {
  try {
    return new RegExp(pattern).test(v)
  } catch {
    return true // a pattern typed wrongly in Master Data must not block anybody here
  }
}

/** The calling code in front of every number of the country: '+1' for '+1 268' */
export const callingCode = (c: FormCountry | undefined) => (c?.dial || '').split(/[ ,]/)[0]

const trunk = (cc: string) => (cc === '1' ? /^1/ : cc === '7' ? /^8/ : cc === '36' ? /^06/ : /^0/)

/** '+' and all digits when the number fits the country, otherwise null */
export function phoneFull(c: FormCountry | undefined, typed: string): string | null {
  const cc = digits(callingCode(c))
  const raw = latin(typed.trim())
  if (!c?.dial || !cc || /[^0-9 ()./+-]/.test(raw)) return null
  const area = c.dial.includes(',') ? '' : digits(c.dial.split(' ')[1] || '')
  let d = digits(raw)
  if (raw.startsWith('+') || d.startsWith('00')) {
    d = d.replace(/^00/, '')
    if (!d.startsWith(cc)) return null
    d = d.slice(cc.length)
  }
  const hit = [d, area + d, d.replace(trunk(cc), '')].find(x => fits(c.phone_pattern || '^[0-9]{4,12}$', x))
  return hit ? `+${cc}${hit}` : null
}

/** The part of a stored number that belongs in the box next to the dial prefix */
export function phoneLocal(c: FormCountry | undefined, full: string) {
  const cc = callingCode(c)
  return cc && full.startsWith(cc) ? full.slice(cc.length) : full
}

/** MISSING = needed, FORMAT = does not look like a tax ID of this country (a warning only), null = fine */
export function taxProblem(c: FormCountry | undefined, tax: string): 'MISSING' | 'FORMAT' | null {
  const n = tax.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  if (!n && c?.no_tax) return null
  if (n.startsWith('TMP')) return 'MISSING'
  if (n && c?.tax_pattern && fits(c.tax_pattern, n)) return null
  if (n.length < 5) return 'MISSING'
  return c?.tax_pattern ? 'FORMAT' : null
}
