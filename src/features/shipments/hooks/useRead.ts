'use client'
import { useCallback, useEffect, useState } from 'react'
import { errorText } from '@/shared/lib/format'

type Answer = PromiseLike<{ data: unknown; error: { message: string } | null }>
/** What the database answered, or why it did not; read once, and again when asked */
export function useRead<T>(ask: () => Answer) {
  const [data, setData] = useState<T | null>(null)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const got = await ask()
    setWhy(got.error ? errorText(got.error) : '')
    if (!got.error) setData(got.data as T)
  }, [ask])
  useEffect(() => {
    load()
  }, [load])
  return { data, why, load }
}
