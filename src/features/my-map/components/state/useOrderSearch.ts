import { useEffect, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { rowsOf } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { mapOrderSearch } from '../../data/map'
import { findsOf, orderWords, type OrderFinds, type OrderRow } from '../../lib/orderSearch'

const TYPING_MS = 300
const NONE: OrderFinds = new Map()

/** Shipments whose purchase and sales orders, or their lines, have the words searched for */
export function useOrderSearch(supabase: Db, company: string, q: string, setErr: (message: string) => void) {
  const [read, setRead] = useState<{ key: string; finds: OrderFinds }>({ key: '', finds: NONE })
  const words = orderWords(q)
  const asked = words.join(' ')
  const key = asked && `${company}|${asked}`
  useEffect(() => {
    if (!key) return
    let off = false
    const t = setTimeout(async () => {
      const list = asked.split(' ')
      const { data, error } = await Promise.resolve(
        mapOrderSearch(supabase, {
          p_words: list,
          p_company: company || undefined,
          p_lang: document.documentElement.lang || 'en',
        }),
      ).catch((e: unknown) => ({ data: null, error: { message: errorText(e) } }))
      if (off) return
      if (error) setErr(error.message)
      setRead({ key, finds: findsOf(list, rowsOf<OrderRow>(data)) })
    }, TYPING_MS)
    return () => {
      off = true
      clearTimeout(t)
    }
  }, [supabase, company, key, asked, setErr])
  // the answer before stays while the next one is on its way, so the list does not flicker
  return { finds: key ? read.finds : NONE, pending: !!key && read.key !== key }
}
