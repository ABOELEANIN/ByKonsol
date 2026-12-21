// Database functions for STEP ASSIGNMENT (who does which process step).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_assign_step */
export const assignStep = (db: Db, args: RpcArgs<'fn_assign_step'>) => db.rpc('fn_assign_step', args)

/** public.fn_my_partner_companies_j */
export const myPartnerCompaniesJ = (db: Db, args: RpcArgs<'fn_my_partner_companies_j'>) =>
  db.rpc('fn_my_partner_companies_j', args)

/** public.fn_unassign_step */
export const unassignStep = (db: Db, args: RpcArgs<'fn_unassign_step'>) => db.rpc('fn_unassign_step', args)
