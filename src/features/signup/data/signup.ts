// Database functions for company registration and the recovery e-mail.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { AnyDb, Db, RpcArgs } from '@/infra/supabase/types'
import type { TaxProblem } from '../lib/phone'
import type { OrgForm } from '../lib/rules'

export type SignupState = 'new' | 'draft' | 'info' | 'held' | 'rejected' | 'active' | 'done' | 'member'

/** What public.fn_signup_me, fn_signup_save and fn_signup_submit answer */
export interface SignupMe {
  state: SignupState
  awaiting_role: boolean
  email: string | null
  full_name: string
  phone: string | null
  phone_country: string | null
  requested_role: 'LM' | 'LD' | null
  extra_orgs: Partial<OrgForm>[]
  /** One entry per organization, the first one first */
  tax_problems: TaxProblem[]
  job_title: string | null
  language: string | null
  organization_name: string | null
  organization_name_local: string | null
  country_code: string | null
  tax_id: string | null
  city: string | null
  address: string | null
  website: string | null
  operating_regime: string | null
  zone_name: string | null
  zone_licence_no: string | null
  org_type: string | null
  legal_structure: string | null
  legal_structure_other: string | null
  trade_capacities: string | null
  modules: string[]
  reason: string | null
}

/** One row of public.fn_signup_list (Portal Super Admin only) */
export interface Registration {
  id: string
  status: 'HELD' | 'ACTIVE'
  hold_reason: 'TAX' | 'NAME' | 'LIMIT' | null
  full_name: string
  email: string
  phone: string | null
  job_title: string | null
  language: string
  organization_name: string
  organization_name_local: string | null
  country_code: string
  tax_id: string
  city: string | null
  address: string | null
  website: string | null
  operating_regime: string | null
  zone_name: string | null
  zone_licence_no: string | null
  org_type: string | null
  legal_structure: string | null
  legal_structure_other: string | null
  trade_capacities: string | null
  modules: string[]
  organization_id: string | null
  joined_existing: boolean
  submitted_at: string
  match: { name: string; account: 'platform' | 'customer' | 'partner' | 'none' } | null
  manager: string | null
  requested_role: 'LM' | 'LD' | null
  tax_fits: boolean
  /** Further organizations of a Logistics Director; exists = the one that already has this Tax ID or name */
  extra_orgs: (Partial<OrgForm> & { tax_fits: boolean; exists: string | null })[]
}

/** public.fn_signup_me: the signed-in person's own registration */
export const signupMe = (db: Db) => db.rpc('fn_signup_me')

/** public.fn_signup_save: keeps a draft after each step */
export const signupSave = (db: Db, p: RpcArgs<'fn_signup_save'>['p']) => db.rpc('fn_signup_save', { p })

/** public.fn_module_levels: how well the compliance modules fit a company of this regime and business */
export const moduleLevels = (db: Db, args: RpcArgs<'fn_module_levels'>) => db.rpc('fn_module_levels', args)

/** public.fn_signup_list */
export const signupList = (db: Db) => db.rpc('fn_signup_list')

/** public.fn_recovery_mine: the signed-in person's verified recovery e-mail */
export const recoveryMine = (db: Db) => db.rpc('fn_recovery_mine')

/** public.fn_password_changed: clears "must change password" for the signed-in person */
export const passwordChanged = (db: Db) => db.rpc('fn_password_changed')

/** public.fn_signup_submit: finish the onboarding as the signed-in person. */
export const signupSubmit = (db: AnyDb) => db.rpc('fn_signup_submit')

/** public.fn_signup_decide: the Portal Super Admin's decision on a registration. */
export const signupDecide = (db: AnyDb, args: RpcArgs<'fn_signup_decide'>) => db.rpc('fn_signup_decide', args)
