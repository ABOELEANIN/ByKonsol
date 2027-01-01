/**
 * STEP 3, CUSTOMS OPTIONS (public.fn_customs_options, docs/adr/0093): which customs regimes a FIN or FOU can use. The app proposes one,
 * Logistics asks for one, and Customs confirms or changes it on the customs file.
 */
export type Option = { regime: string; state: 'FITS' | 'APPROVAL' | 'OUT'; why: string[] }
export type CustomsOptions = {
  may: boolean
  proposed: string | null
  asked: { regime: string; why: string | null; on: string; by: string | null } | null
  /** Authorities whose registration has ended, or that a customs rule names without one; only a warning */
  registers: { code: string; until: string | null }[]
  options: Option[]
}
export const STATES = { FITS: 'Fits', APPROVAL: 'Approval required', OUT: 'Not possible' }
const WHY: Record<string, string> = {
  SIDE: 'Only a company in that kind of zone has it.',
  MODULE: 'Its module is switched off for this organization.',
  LAW: 'An approved customs rule prohibits it for these goods.',
  PROFILE: 'It is not in the customs profile of the company.',
  EXPIRED: 'Its authorization in the customs profile has expired.',
  CAPACITY: 'The company trades these goods in another capacity.',
  SCENARIO: 'It does not fit the export scenario of this shipment.',
  EARLIER: 'The earlier declaration of these goods is missing on the customs file.',
  RULE: 'An approved customs rule asks for an approval.',
}
export const whyOf = (o: Option) => o.why.map(w => WHY[w] ?? w)
/** What can be chosen, and whether the choice needs a reason */
export const choosable = (c: CustomsOptions) => c.options.filter(o => o.state !== 'OUT')
export const needsReason = (c: CustomsOptions, regime: string) =>
  c.options.find(o => o.regime === regime)?.state === 'APPROVAL'
