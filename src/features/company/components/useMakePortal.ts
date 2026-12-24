'use client'
import { useEffect, useMemo, useReducer, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { makePortalCompany, portalCompanyCandidates } from '../data/structure'
import { asCandidate, becameText, type Candidate, type Company } from '../lib/companies'

type Flash = (text: string, ok?: boolean) => void

/** Makes an external organization a Portal Customer: one that is open already, or one that is searched for. */
export function useMakePortal({ flash, onMade }: { flash: Flash; onMade: (id: string) => void }) {
  const supabase = useMemo(() => createClient(), [])
  const [open, setOpen] = useState(false)
  const [fixed, setFixed] = useState(false)
  const [search, setSearch] = useState('')
  const [found, setFound] = useState<Candidate[]>([])
  const [pick, setPick] = useState<Candidate | null>(null)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const [round, again] = useReducer((n: number) => n + 1, 0)

  useEffect(() => {
    if (!open || fixed) return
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
  }, [search, open, fixed, round, supabase])

  function start(c?: Company) {
    const one = c ? asCandidate(c) : null
    setFixed(!!one)
    setSearch('')
    setFound(one ? [one] : [])
    setPick(one)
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
    setOpen(false)
    onMade(pick.id)
  }
  return {
    ...{ open, fixed, search, find, found, why, again, pick, setPick, busy, start, make },
    close: () => setOpen(false),
  }
}
export type MakePortal = ReturnType<typeof useMakePortal>
