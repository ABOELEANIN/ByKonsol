import type { SupabaseClient } from '@supabase/supabase-js'
import type { createClient } from './client'
import type { Database } from './database.types'

/** The typed browser client every feature's data/ functions take as their first argument. */
export type Db = ReturnType<typeof createClient>

/** Arguments of a public database function, as `npm run db:types` generated them. */
export type RpcArgs<F extends keyof Database['public']['Functions']> = Database['public']['Functions'][F]['Args']

/** Any typed Supabase client: browser, server (cookies) or service role. API routes' data/ functions take it. */
export type AnyDb = SupabaseClient<Database>
