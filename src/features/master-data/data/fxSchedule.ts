// Database calls for the EXCHANGE RATES card on the Settings page.
import type { Db } from '@/infra/supabase/types'

/** public.fn_fx_schedule_get: the switch and the last run; null for anybody but a portal admin. */
export const fxSchedule = (db: Db) => db.rpc('fn_fx_schedule_get')

/** public.fn_fx_schedule_set: turns the daily update on or off (portal admins only). */
export const fxScheduleSet = (db: Db, enabled: boolean) => db.rpc('fn_fx_schedule_set', { p_enabled: enabled })
