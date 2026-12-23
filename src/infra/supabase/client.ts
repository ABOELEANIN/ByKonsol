import { wrapClient } from '@/infra/cache/bcache'
import { createBrowserClient } from '@supabase/ssr'
import { safeFetch } from './safeErrors'
import type { Database } from './database.types'

function __bykRawClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
    { global: { fetch: safeFetch } },
  )
}

export function createClient(...a: Parameters<typeof __bykRawClient>): ReturnType<typeof __bykRawClient> {
  return wrapClient(__bykRawClient(...a))
}
