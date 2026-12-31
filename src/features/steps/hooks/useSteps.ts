import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { openSteps } from '../data/steps'
import type { Steps } from '../lib/steps'

/** What is open and what was finished. The page only reads: a step is done on its own page. */
export function useSteps() {
  const db = useMemo(() => createClient(), [])
  const [steps, setSteps] = useState<Steps | null>(null)
  const [none, setNone] = useState(false)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await openSteps(db)
    setWhy(error ? errMsg(error) : '')
    if (error) return
    setSteps(recordOf<Steps>(data))
    setNone(!data)
  }, [db])
  useEffect(() => void load(), [load])
  return { steps, none, why, load }
}
