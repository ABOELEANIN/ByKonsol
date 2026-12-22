// The countries of the registration form. The number formats themselves are checked in the database when a step is saved
// (public.fn_phone_full and public.fn_signup_tax_problem), against Master Data > Countries (md.cnt).

/** One country of the registration form, as public.fn_signup_countries returns it */
export interface FormCountry {
  code: string
  /** In the language of the person */
  name: string
  /** '+20', '+1 268' or '+1 809, +1 829' */
  dial: string | null
  /** Example mobile number after the calling code: '100 123 4567' */
  phone_format: string | null
  /** In words, in the language of the person */
  tax_format: string | null
  /** The country issues no tax numbers */
  no_tax: boolean
  flag: string | null
}

/** MISSING = needed, FORMAT = does not look like a tax ID of this country (a warning only) */
export type TaxProblem = 'MISSING' | 'FORMAT' | null

/** The calling code in front of every number of the country: '+1' for '+1 268' */
export const callingCode = (c: FormCountry | undefined) => (c?.dial || '').split(/[ ,]/)[0]

/** The part of a stored number that belongs in the box next to the dial prefix */
export function phoneLocal(c: FormCountry | undefined, full: string) {
  const cc = callingCode(c)
  return cc && full.startsWith(cc) ? full.slice(cc.length) : full
}
