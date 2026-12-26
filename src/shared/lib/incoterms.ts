// The 11 rules of Incoterms 2020. Four of them are made for goods that are loaded loose on board a ship;
// for containers, air and road the ICC advises the rule beside it (md.inc.use_instead).
export const INCOTERMS = ['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP']

const BETTER: Record<string, string> = { FAS: 'FCA', FOB: 'FCA', CFR: 'CPT', CIF: 'CIP' }

/** The warning for an Incoterm that does not fit; every mode of transport of a shipment is container, air or road */
export function incotermWarning(incoterm: string, mode: string): string {
  const better = BETTER[incoterm]
  return better && mode
    ? `${incoterm} is made for loose cargo on board a ship. For containers, air and road use ${better}.`
    : ''
}
