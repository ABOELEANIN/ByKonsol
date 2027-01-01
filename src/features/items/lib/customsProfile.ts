/** The customs profile of an item, approved once (public.fn_item_customs, docs/adr/0098) */
import { IMPORT_PURPOSES } from '@/features/customs/names'

type Text = string | null
type Profile = {
  hs: string
  origin: Text
  manufacturer: Text
  purpose: Text
  authorities: string[]
  until: Text
  note: Text
  by: Text
  at: string
  state: 'COUNTS_NOW' | 'NOT_VALID' | 'REPLACED_BY'
}
type Accepted = { declaration: Text; line: number; on: string; declared: string; accepted: string }
export type ItemCustoms = {
  item: string
  hs: Text
  origin: Text
  /** The Customs Manager, the Logistics Director and the Logistics Manager approve it */
  may: boolean
  profiles: Profile[]
  authorities: { code: string; name: string }[]
  accepted: Accepted[]
}
export const PROFILE_STATES = {
  COUNTS_NOW: 'Approved, it fills every new declaration',
  NOT_VALID: 'Its last day has passed',
  REPLACED_BY: 'A newer profile took its place',
}
export type ProfileForm = Record<'hs' | 'origin' | 'manufacturer' | 'purpose' | 'until' | 'note', string> & {
  authorities: string[]
}
/** The newest profile goes on; the first one begins with what stands on the item */
export function profileForm(c: ItemCustoms): ProfileForm {
  const p: Partial<Profile> = c.profiles[0] ?? { hs: c.hs ?? '', origin: c.origin }
  const said = (k: 'hs' | 'origin' | 'manufacturer' | 'purpose' | 'until' | 'note') => p[k] ?? ''
  return {
    ...{ hs: said('hs'), origin: said('origin'), manufacturer: said('manufacturer'), purpose: said('purpose') },
    ...{ until: p.state === 'NOT_VALID' ? '' : said('until'), note: said('note'), authorities: p.authorities ?? [] },
  }
}
export const toggled = (all: string[], one: string) => (all.includes(one) ? all.filter(x => x !== one) : [...all, one])
export const purposeName = (code: Text) => IMPORT_PURPOSES.find(p => p.value === code)?.label ?? null
/** Customs took another code than the item has now */
export const otherCodes = (c: ItemCustoms) => c.accepted.filter(a => a.accepted !== c.hs).length
