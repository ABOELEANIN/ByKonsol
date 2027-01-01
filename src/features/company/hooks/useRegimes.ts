'use client'
import { useEffect, useMemo, useState } from 'react'
import { useLocale } from '@/infra/i18n/client'
import { createClient } from '@/infra/supabase/client'
import { rowsOf } from '@/shared/lib/answers'
import { listRegimes } from '../data/orgTypes'

/** One operating regime; `side` says where its goods stand for customs */
type Regime = { code: string; side: 'MAINLAND' | 'FREE_ZONE' | 'ECONOMIC_ZONE'; name: string }

/** The operating regimes in the language of the viewer (core.operating_regime) */
export function useRegimes() {
  const supabase = useMemo(() => createClient(), [])
  const locale = useLocale()
  const [regimes, setRegimes] = useState<Regime[]>([])
  useEffect(() => {
    listRegimes(supabase, { p_lang: locale }).then(({ data }) => setRegimes(rowsOf<Regime>(data)))
  }, [supabase, locale])
  return regimes
}
