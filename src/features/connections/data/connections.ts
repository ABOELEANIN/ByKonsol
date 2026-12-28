// Database calls for the connections of an organization (public.organization_connections). Components call these instead of
// .rpc() (docs/adr/0006-data-access.md).
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_connections_mine: the requests to and from the organization, those that wait first. */
export const connectionsMine = (db: Db) => db.rpc('fn_connections_mine')

/** public.fn_connection_decide: accepts or declines a request; only the Logistics Manager of the organization that was asked. */
export const decideConnection = (db: Db, args: RpcArgs<'fn_connection_decide'>) => db.rpc('fn_connection_decide', args)
