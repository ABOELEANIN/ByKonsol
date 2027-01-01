// The rules of the trade agreements as the database gives them: by version of the protocol, HS code and days.
import type { Version } from './origin'
import type { Mark } from './questions'

export const VERSIONS: { value: Version; label: string }[] = [
  { value: 'ORIGINAL', label: 'Original rules (2012)' },
  { value: 'REVISED', label: 'Revised rules (2023)' },
]
export const versionName = (v?: Version | null) => VERSIONS.find(x => x.value === v)?.label

export type AgreementRule = {
  scheme_code: string
  rule_code: string
  /** The beginning of the HS code of the goods; empty: all goods */
  hs_prefix: string
  effective_from: string
  effective_to: string | null
  protocol_version: Version | null
  group_code: string
  measure: 'MIN_PCT' | 'MAX_PCT'
  pct: number
  basis: 'VALUE' | 'QUANTITY'
  rule_set: string
  requirement: string | null
  excludes: string | null
  condition: string | null
  source: string | null
  provisional: boolean
  /** 2, 4 or 6: foreign material counts only when it has the same chapter, heading or subheading as the goods */
  hs_digits: number | null
}
export type Countries = {
  cumulation: 'BILATERAL' | 'DIAGONAL'
  protocol_version: Version | null
  effective_from: string
  effective_to: string | null
  codes: string
}
export type AgreementInfo = {
  scheme_code: string
  short: string | null
  marks: Record<Mark, boolean | null>
  name: string
  law: string | null
  url: string | null
  confirmed_on: string | null
  countries: Countries[]
}
export type RuleBook = { is_admin: boolean; agreements: AgreementInfo[]; rules: AgreementRule[] }

/** The agreements that have rules or a short name, each with its own rules; one agreement alone when it was chosen */
export const bySchemes = (b: RuleBook, only = '') =>
  b.agreements
    .filter(a => !only || a.scheme_code === only)
    .map(a => ({ ...a, rules: b.rules.filter(r => r.scheme_code === a.scheme_code) }))
    .filter(a => a.rules.length > 0 || a.short)

/** A rule that is over or has not begun does not decide an export of today */
export const inForce = (r: { effective_from: string; effective_to: string | null }, day: string) =>
  r.effective_from <= day && (!r.effective_to || r.effective_to >= day)

const BOXES = [
  ...(['rule_code', 'hs_prefix', 'pct', 'protocol_version', 'effective_from', 'effective_to'] as const),
  ...(['requirement', 'excludes', 'condition', 'source', 'hs_digits'] as const),
]
export type RuleForm = Record<(typeof BOXES)[number], string> & {
  provisional: boolean
  copy: boolean
  /** Which stored rule is changed, or was copied */
  key: Pick<AgreementRule, 'scheme_code' | 'rule_code' | 'hs_prefix' | 'effective_from'>
}
/** What foreign material has to share with the goods to count against the limit */
export const DIGITS = [
  { value: '', label: 'All foreign material counts' },
  { value: '2', label: 'Only material of the same chapter (2 digits)' },
  { value: '4', label: 'Only material of the same heading (4 digits)' },
  { value: '6', label: 'Only material of the same subheading (6 digits)' },
]
/** The first rule of an agreement: a limit for foreign material that nobody has compared with the law yet */
export const firstRule = (scheme_code: string): RuleForm => ({
  ...(Object.fromEntries(BOXES.map(k => [k, ''])) as Record<(typeof BOXES)[number], string>),
  ...{ provisional: true, copy: true, key: { scheme_code, rule_code: '', hs_prefix: '', effective_from: '' } },
})
export type MarksForm = Record<Mark, string> & { scheme_code: string }
export const marksForm = (a: Pick<AgreementInfo, 'scheme_code' | 'marks'>): MarksForm => ({
  ...{ scheme_code: a.scheme_code, third_party_invoice: String(a.marks.third_party_invoice ?? '') },
  ...{ triangular_trade: String(a.marks.triangular_trade ?? '') },
  issued_afterwards: String(a.marks.issued_afterwards ?? ''),
})
/** A copy begins without its days: the person says from when it holds. Nobody has compared it with the law yet. */
export function ruleForm(r: AgreementRule, copy = false): RuleForm {
  const text = Object.fromEntries(BOXES.map(k => [k, String(r[k] ?? '')])) as Record<(typeof BOXES)[number], string>
  const { scheme_code, rule_code, hs_prefix, effective_from } = r
  return {
    ...text,
    ...(copy ? { effective_from: '', effective_to: '', source: '' } : {}),
    ...{ provisional: copy || r.provisional, copy, key: { scheme_code, rule_code, hs_prefix, effective_from } },
  }
}
