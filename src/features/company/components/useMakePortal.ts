'use client'
import { useEffect, useMemo, useReducer, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { makePortalCompany, portalCompanyCandidates, upgradePlan } from '../data/structure'
import { asCandidate, becameText, type Candidate, type Company, type UpgradePlan } from '../lib/companies'

type Flash = (text: string, ok?: boolean) => void

/** What is known of the picked organization; asked again at every step. */
function usePlan(id: string | undefined, step: Step) {
  const [supabase] = useState(createClient)
  const [plan, setPlan] = useState<UpgradePlan | null>(null)
  const [why, setWhy] = useState('')
  const [round, again] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    setPlan(null)
    setWhy('')
    if (!id) return
    let gone = false
    upgradePlan(supabase, { p_company: id }).then(({ data, error }) => {
      if (gone) return
      if (error) setWhy(errMsg(error))
      else setPlan(recordOf<UpgradePlan>(data))
    })
    return () => {
      gone = true
    }
  }, [supabase, id, step, round])
  return { plan, planWhy: why, planAgain: again }
}

/** 1 the upgrade, 2 the Logistics Manager, 3 the modules, 4 the connections */
export type Step = 1 | 2 | 3 | 4

/** The guided window: an external organization, one that is open already or one that is searched for, becomes a Portal
 *  Customer. A Portal Customer whose set-up is not finished goes on with step 2. */
export function useMakePortal({ flash, onChanged }: { flash: Flash; onChanged: (id: string) => void }) {
  const supabase = useMemo(() => createClient(), [])
  const [open, setOpen] = useState(false)
  const [fixed, setFixed] = useState(false)
  const [search, setSearch] = useState('')
  const [found, setFound] = useState<Candidate[]>([])
  const [pick, setPick] = useState<Candidate | null>(null)
  const [step, setStep] = useState<Step>(1)
  const plan = usePlan(open ? pick?.id : undefined, step)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const [round, again] = useReducer((n: number) => n + 1, 0)

  useEffect(() => {
    if (!open || fixed || step > 1) return
    setWhy('')
    const term = search.trim()
    if (term.length < 2) {
      setFound([])
      return
    }
    let gone = false // a later letter was typed: this answer is not wanted any more
    const t = setTimeout(async () => {
      const { data, error } = await portalCompanyCandidates(supabase, { p_q: term })
      if (gone) return
      setWhy(error ? errMsg(error) : '') // no answer is not "no such organization"
      setFound(rowsOf(data))
    }, 250)
    return () => {
      gone = true
      clearTimeout(t)
    }
  }, [search, open, fixed, step, round, supabase])

  function start(c?: Company) {
    const one = c ? asCandidate(c) : null
    setFixed(!!one)
    setSearch('')
    setFound(one ? [one] : [])
    setPick(one)
    setStep(c?.company_type === 'customer' ? 2 : 1)
    setOpen(true)
  }
  function find(text: string) {
    setSearch(text)
    setPick(null)
  }
  async function make() {
    if (!pick) return
    setBusy(true)
    const { data, error } = await makePortalCompany(supabase, { p_company: pick.id, p_type: 'customer' })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(becameText(data as Parameters<typeof becameText>[0]))
    setStep(2)
    onChanged(pick.id)
  }
  function close() {
    setOpen(false)
    if (pick && step > 1) onChanged(pick.id) // the list shows the manager who was chosen in the window
  }
  return {
    ...{ open, fixed, search, find, found, why, again, pick, setPick, busy, start, make, close, flash },
    ...{ step, go: setStep, ...plan },
  }
}
export type MakePortal = ReturnType<typeof useMakePortal>
