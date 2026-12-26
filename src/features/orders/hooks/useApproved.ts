import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/approved'
import { sourceOf, type Differences, type SourceForm, type Sources, type Version } from '../lib/approved'
import type { ClassForm, Classes } from '../lib/classes'

/** One answer of the database, read when the part of the page opens */
function useAnswer<T>(ask: () => PromiseLike<{ data: unknown; error: unknown }>, of: (data: unknown) => T | null) {
  const [answer, setAnswer] = useState<T | null>(null)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const { data: got, error } = await ask()
    setWhy(error ? errMsg(error) : '')
    if (!error) setAnswer(of(got))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- both belong to the part of the page
  }, [])
  useEffect(() => void load(), [load])
  return { answer, why, load }
}

export const useDifferences = () => useAnswer(() => data.orderDifferences(createClient()), recordOf<Differences>)
export const useVersions = (order: string) =>
  useAnswer(() => data.orderVersions(createClient(), order), rowsOf<Version>)

/** The connected systems: the key of a new one is told once and never stored here */
export function useSources(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const { answer, why, load } = useAnswer(() => data.orderSources(db), recordOf<Sources>)
  const [busy, setBusy] = useState(false)
  const [key, setKey] = useState('')
  const [form, ending] = [useWindow<SourceForm>(), useWindow<{ id: string; name: string }>()]

  async function run(p: Parameters<typeof data.saveSource>[1]) {
    setBusy(true)
    const { data: got, error } = await data.saveSource(db, p)
    setBusy(false)
    flash(error ? errMsg(error) : 'Saved', !error)
    if (error) return false
    setKey(recordOf<{ key?: string }>(got)?.key ?? '')
    await load()
    return true
  }
  return {
    ...{ home: answer, why, load, busy, key, form, ending },
    forget: () => setKey(''),
    connect: (f: SourceForm) => form.save(() => run(sourceOf(f))),
    end: (id: string) => ending.save(() => run({ close: id })),
  }
}
export type SourcesModel = ReturnType<typeof useSources>

/** The rules for machinery, tools and samples, and what the lines of purchase orders are meant for */
export function useClasses(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const { answer, why, load } = useAnswer(() => data.orderClasses(db), recordOf<Classes>)
  const [busy, setBusy] = useState(false)
  const form = useWindow<ClassForm>()

  async function run(ask: () => PromiseLike<{ error: unknown }>, done: string) {
    setBusy(true)
    const { error } = await ask()
    setBusy(false)
    flash(error ? errMsg(error) : done, !error)
    if (!error) await load()
    return !error
  }
  return {
    ...{ home: answer, why, load, busy, form },
    save: (f: ClassForm) => form.save(() => run(() => data.saveClass(db, f), 'Saved')),
    step: (id: string, action: string, note = '') => run(() => data.stepClass(db, { id, action, note }), 'Saved'),
    use: (line_id: string, purpose: string) => run(() => data.saveLineUse(db, { line_id, purpose }), 'Saved'),
  }
}
export type ClassesModel = ReturnType<typeof useClasses>
