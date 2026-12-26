// Server side (admin client): Google / Microsoft mail sign-in app settings, refresh-token rotation and the WhatsApp keys.
// lib/ calls these instead of .rpc() (docs/adr/0006-data-access.md).
import type { createAdminClient } from '@/infra/supabase/admin'
import type { RpcArgs } from '@/infra/supabase/types'

type AdminDb = ReturnType<typeof createAdminClient>

/** public.fn_google_oauth_client */
export const googleOauthClient = (db: AdminDb) => db.rpc('fn_google_oauth_client')
/** public.fn_microsoft_oauth_client */
export const microsoftOauthClient = (db: AdminDb) => db.rpc('fn_microsoft_oauth_client')
/** public.fn_email_rotate_refresh */
export const emailRotateRefresh = (db: AdminDb, args: RpcArgs<'fn_email_rotate_refresh'>) =>
  db.rpc('fn_email_rotate_refresh', args)
/** public.fn_whatsapp_client: the keys of the ByKONSOL WhatsApp number */
export const whatsappClient = (db: AdminDb) => db.rpc('fn_whatsapp_client')

/** public.fn_wecom_client: the keys of the ByKONSOL app at WeCom */
export const wecomClient = (db: AdminDb) => db.rpc('fn_wecom_client')
