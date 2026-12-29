// The rules of Incoterms 2020. FCA stands here twice, by the place where the seller hands over, because another side pays the way
// to the carrier (docs/adr/0047). Four rules are made for goods that are loaded loose on board a ship; for containers, air and
// road the ICC advises the rule beside it (md.inc.use_instead).
// Every list shows them in these two groups and in this sequence (md.inc.mot_scope holds the same groups).
const MULTIMODAL: Record<string, string> = {
  EXW: 'Ex Works',
  FCS: 'Free Carrier, shipper premises',
  FCC: 'Free Carrier, carrier premises',
  CPT: 'Carriage Paid To',
  CIP: 'Carriage and Insurance Paid To',
  DAP: 'Delivered At Place',
  DPU: 'Delivered at Place Unloaded',
  DDP: 'Delivered Duty Paid',
}
const MARITIME: Record<string, string> = {
  FAS: 'Free Alongside Ship',
  FOB: 'Free On Board',
  CFR: 'Cost and Freight',
  CIF: 'Cost, Insurance and Freight',
}
const NAMES: Record<string, string> = { ...MULTIMODAL, ...MARITIME }
const INCOTERMS = Object.keys(NAMES)

const groupOf = (code: string) => (code in MULTIMODAL ? 'MULTIMODAL' : code in MARITIME ? 'MARITIME' : undefined)

/** The code with its name, "EXW · Ex Works"; a code that is not in the list stays as it is */
export const incotermLabel = (code: string | null | undefined, name = NAMES[code ?? '']) =>
  [code, name].filter(Boolean).join(' · ')

/** In the sequence of the list; a code that Master Data has and this list has not comes last */
export function inIncotermOrder<T extends { code: string }>(list: T[]): T[] {
  const place = (code: string) => (code in NAMES ? INCOTERMS.indexOf(code) : INCOTERMS.length)
  return [...list].sort((a, b) => place(a.code) - place(b.code))
}

/** The choices of every field where an Incoterm is chosen: all of them, or those that Master Data has */
export const incotermOptions = (list: { code: string; name?: string }[] = INCOTERMS.map(code => ({ code }))) =>
  inIncotermOrder(list).map(i => ({
    value: i.code,
    label: incotermLabel(i.code, i.name || undefined),
    group: groupOf(i.code),
  }))

/** The official name for papers that leave the program, where nobody knows FCS and FCC */
export const FCA_ON_PAPER: Record<string, string> = { FCS: 'FCA (shipper premises)', FCC: 'FCA (carrier premises)' }

/** What to answer when a file or a person says only FCA */
export const FCA_WHERE = 'FCA needs its place: choose FCS (shipper premises) or FCC (carrier premises)'

const BETTER: Record<string, string> = { FAS: 'FCC', FOB: 'FCC', CFR: 'CPT', CIF: 'CIP' }

/** The warning for an Incoterm that does not fit; every mode of transport of a shipment is container, air or road */
export function incotermWarning(incoterm: string, mode: string): string {
  const better = BETTER[incoterm]
  return better && mode
    ? `${incoterm} is made for loose cargo on board a ship. For containers, air and road use ${better}.`
    : ''
}
