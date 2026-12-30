import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Db } from '@/infra/supabase/types'
import { errorText } from '@/shared/lib/format'

/** What the database answered, or why it did not. `ask` stays the same between two draws of the screen. */
export function useRead<T>(ask: (db: Db) => PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const [data, setData] = useState<T | null>(null)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const got = await ask(createClient())
    setWhy(got.error ? errorText(got.error) || 'Something went wrong' : '')
    if (!got.error) setData(got.data as T)
  }, [ask])
  useEffect(() => void load(), [load])
  return { data, why, load }
}
