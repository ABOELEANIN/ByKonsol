/**
 * The 12 customs regimes (cst.regime, docs/adr/0092): under which customs status goods move. `value` is the word the database keeps
 * on a declaration, `code` the code of the regime. An ICD takes the regimes of an import, an ECD those of an export.
 */
type Way = 'IMPORT' | 'EXPORT'
type Regime = { value: string; code: string; label: string; ways: Way[] }

const IN: Way[] = ['IMPORT']
const OUT: Way[] = ['EXPORT']
export const REGIMES: Regime[] = [
  { value: 'HOME_USE', code: 'FNL', label: 'FNL · Permanent Import / Final Release', ways: IN },
  { value: 'TEMP_ADMISSION', code: 'TAD', label: 'TAD · Temporary Admission', ways: IN },
  { value: 'DRAWBACK', code: 'DRW', label: 'DRW · Drawback', ways: IN },
  { value: 'TEMP_IMPORT', code: 'TMP', label: 'TMP · Temporary Release', ways: IN },
  { value: 'FREE_ZONE', code: 'FZN', label: 'FZN · Free Zone', ways: IN },
  { value: 'ECONOMIC_ZONE', code: 'EZN', label: 'EZN · Special Economic Zone', ways: IN },
  { value: 'BONDED', code: 'BWH', label: 'BWH · Customs Bonded Warehouse', ways: IN },
  { value: 'TRANSIT', code: 'TRN', label: 'TRN · Transit', ways: ['IMPORT', 'EXPORT'] },
  { value: 'EXPORT', code: 'EXF', label: 'EXF · Export Permanent', ways: OUT },
  { value: 'TEMP_EXPORT', code: 'EXT', label: 'EXT · Export Temporary', ways: OUT },
  { value: 'RE_EXPORT', code: 'REX', label: 'REX · Re-export', ways: OUT },
  { value: 'RE_IMPORT', code: 'RIM', label: 'RIM · Re-import', ways: IN },
]
/** Regimes that need their module to be on (cst.fn_regime_off) */
const OWN_MODULE = ['BWH', 'TRN', 'EXT', 'REX', 'RIM']
/** The regimes that a declaration of this type can have; `off` = the modules that are switched off */
export const regimesFor = (type?: string | null, off: string[] = []) =>
  REGIMES.filter(
    r =>
      r.ways.includes(type === 'ECD' ? 'EXPORT' : 'IMPORT') && !(OWN_MODULE.includes(r.code) && off.includes(r.code)),
  )
/** Some of them, in the order of the list */
export const someRegimes = (...values: string[]) => REGIMES.filter(r => values.includes(r.value))
export const regimeWords = (value?: string | null) => REGIMES.find(r => r.value === value)?.label ?? value ?? ''
