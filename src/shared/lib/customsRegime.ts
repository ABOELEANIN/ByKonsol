/**
 * The customs regimes of a site and of its lots, as the screens name them. A site outside every zone is a MAINLAND site;
 * the database keeps the code DOMESTIC for it.
 */
export const CUSTOMS_REGIMES = [
  { value: 'TEMPORARY_ADMISSION', label: 'TEMPORARY ADMISSION' },
  { value: 'DRAWBACK', label: 'DRAWBACK' },
  { value: 'FREE_ZONE', label: 'FREE ZONE' },
  { value: 'ECONOMIC_ZONE', label: 'ECONOMIC ZONE' },
  { value: 'BONDED', label: 'BONDED' },
  { value: 'QIZ', label: 'QIZ' },
  { value: 'DOMESTIC', label: 'MAINLAND' },
]

export const regimeLabel = (v?: string | null) => CUSTOMS_REGIMES.find(r => r.value === v)?.label || v || ''

/** Where an external organization of the own country is (docs/adr/0069) */
export const PARTY_AREAS = CUSTOMS_REGIMES.filter(r => ['DOMESTIC', 'FREE_ZONE', 'ECONOMIC_ZONE'].includes(r.value))
