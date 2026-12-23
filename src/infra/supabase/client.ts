import { wrapClient } from '@/infra/cache/bcache'
import { createBrowserClient } from '@supabase/ssr'
import { screenLanguage } from '@/infra/i18n/shown'
import { typingFetch } from './safeErrors'
import type { Database } from './database.types'

function __bykRawClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
    {
      global: { fetch: typingFetch(() => (typeof document === 'undefined' ? null : screenLanguage(document.cookie))) },
    },
  )
}

export function createClient(...a: Parameters<typeof __bykRawClient>): ReturnType<typeof __bykRawClient> {
  return wrapClient(__bykRawClient(...a))
}
