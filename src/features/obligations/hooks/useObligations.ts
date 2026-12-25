import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { usePapers } from '@/features/customs/papers'
import { createClient } from '@/infra/supabase/client'
import type { Json } from '@/infra/supabase/database.types'
import { recordOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/obligations'
import { sentRelease } from '../lib/forms'
import type { Home, Releases } from '../lib/obligations'

export type Tab = 'OWED' | 'CHANGES' | 'RELEASES' | 'COVER' | 'TREATMENT'

/** The page CUSTOMS OBLIGATIONS: what is read, and every change that can be made */
export function useObligations(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [releases, setReleases] = useState<Releases | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<Tab>('OWED')
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const [shown, show] = useState('')
  const [change, treatment, release] = [useWindow<Values>(), useWindow<Values>(), useWindow<Values>()]

  const load = useCallback(async () => {
    const [owed, moved] = await Promise.all([data.obligationsHome(db, !all), data.releasesHome(db)])
    const error = owed.error || moved.error
    setWhy(error ? errMsg(error) : '')
    if (error) return
    setHome(recordOf<Home>(owed.data))
    setReleases(recordOf<Releases>(moved.data))
  }, [db, all])
  useEffect(() => void load(), [load])

  /** Runs one change and tells how it ended; true when it is stored */
  async function run(call: () => PromiseLike<{ error: unknown }>, done = 'Saved') {
    setBusy(true)
    const { error } = await call()
    setBusy(false)
    flash(error ? errMsg(error) : done, !error)
    if (!error) await load()
    return !error
  }
  const papers = usePapers({ db, organization: home?.organization ?? '', busy, flash, change: run })
  return {
    ...{ home, releases, why, load, tab, setTab, all, setAll, busy, papers, shown, show, change, treatment, release },
    /** The release whose window is open, as it is now */
    shownRelease: releases?.moves.find(r => r.id === shown),
    saveChange: (p: Values) => change.save(() => run(() => data.saveChange(db, p))),
    changeStep: (p: Json) => run(() => data.changeStep(db, p)),
    saveTreatment: (p: Values) => treatment.save(() => run(() => data.saveTreatment(db, p))),
    saveRelease: (p: Values) => release.save(() => run(() => data.saveRelease(db, sentRelease(p)))),
    releaseStep: (p: Json) => run(() => data.releaseStep(db, p)),
  }
}
export type Obligations = ReturnType<typeof useObligations>
export type Loaded = Obligations & { home: Home; releases: Releases }
