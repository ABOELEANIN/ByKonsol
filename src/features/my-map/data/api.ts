// Database functions the truck routes API routes call (server side, any Supabase client).
// Routes call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { AnyDb, RpcArgs } from '@/infra/supabase/types'

/** public.fn_truck_route_log */
export const truckRouteLog = (db: AnyDb, args: RpcArgs<'fn_truck_route_log'>) => db.rpc('fn_truck_route_log', args)

/** public.fn_truck_route_points */
export const truckRoutePoints = (db: AnyDb, args: RpcArgs<'fn_truck_route_points'>) =>
  db.rpc('fn_truck_route_points', args)
