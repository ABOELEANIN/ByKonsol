import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Json } from '@/infra/supabase/database.types'
import { recordOf } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/origin'
import type { CheckForm, ReplyForm } from '../lib/questions'
import { proofPayload, type Comparison, type Home, type Proof, type ProofForm, type Step } from '../lib/origin'

export type Tab = 'PROOFS' | 'COMPARE' | 'RULES' | 'LOTS'

/** The page PROOF OF ORIGIN: what is read, and every change that can be made */
export function useOrigin(flash: (msg: string, ok?: boolean) => void) {
  const db = useMemo(() => createClient(), [])
  const [home, setHome] = useState<Home | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<Tab>('PROOFS')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Comparison | null>(null)
  const asked = useLatest()
  const proof = useWindow<ProofForm>()
  const step = useWindow<{ proof: Proof; step: Step }>()
  const check = useWindow<CheckForm>()
  const reply = useWindow<ReplyForm>()
  const [about, setAbout] = useState('')

  const load = useCallback(async () => {
    const { data: answer, error } = await data.originHome(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setHome(recordOf<Home>(answer))
  }, [db])
  useEffect(() => void load(), [load])

  async function change(run: () => PromiseLike<{ error: unknown }>) {
    setBusy(true)
    const { error } = await run()
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return false
    }
    flash('Saved')
    void load()
    return true
  }
  /** An answer to an earlier question is taken away first, so that it never stands beside the new one */
  async function compare(consumption: string, exWorks: string) {
    const newest = forget()
    setBusy(true)
    const { data: answer, error } = await data.compare(db, Number(consumption), Number(exWorks))
    setBusy(false)
    if (!newest()) return
    if (error) flash(errMsg(error), false)
    else setResult(recordOf<Comparison>(answer))
  }
  function forget() {
    setResult(null)
    return asked()
  }
  return {
    ...{ home, why, load, tab, setTab, busy, proof, step, result, compare },
    ...{ flash, forget, check, reply, setAbout },
    /** The proof whose questions and checks are open, as it is now */
    about: home?.proofs.find(p => p.id === about),
    saveAnswer: (p: Json) => change(() => data.saveAnswer(db, p)),
    saveCheck: (f: CheckForm) => check.save(() => change(() => data.saveCheck(db, f))),
    answerCheck: (f: ReplyForm) => reply.save(() => change(() => data.answerCheck(db, f))),
    saveProof: (f: ProofForm) => proof.save(() => change(() => data.saveProof(db, proofPayload(f)))),
    saveStep: (p: Json) => step.save(() => change(() => data.proofStep(db, p))),
  }
}
export type Origin = ReturnType<typeof useOrigin>
