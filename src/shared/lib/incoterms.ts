// The rules of Incoterms 2020. FCA stands here twice, by the place where the seller hands over, because another side pays the way
// to the carrier (docs/adr/0046). Four rules are made for goods that are loaded loose on board a ship; for containers, air and
// road the ICC advises the rule beside it (md.inc.use_instead).
export const INCOTERMS = ['EXW', 'FCS', 'FCC', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP']

/** What the two codes of FCA mean; the other codes are the official ones */
export const FCA_PLACES: Record<string, string> = {
  FCS: 'Free Carrier, shipper premises',
  FCC: 'Free Carrier, carrier premises',
}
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
