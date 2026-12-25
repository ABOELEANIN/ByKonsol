import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { towerHome } from '../data/tower'
import type { Home } from '../lib/tower'

/** The control tower only reads: every figure is changed on its own page */
export function useTower() {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await towerHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(data))
  }, [db])
  useEffect(() => void load(), [load])
  return { home, why, load }
}
