'use client'
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errMsg } from '@/shared/ui/kit'
import { makePortalCompany, portalCompanyCandidates } from '../data/structure'
import { asCandidate, becameText, type Candidate, type Company } from '../lib/companies'

type Flash = (text: string, ok?: boolean) => void

/** Makes an external organization a client of the portal: one that is open already, or one that is searched for. */
export function useMakePortal({ flash, onMade }: { flash: Flash; onMade: (id: string) => void }) {
  const supabase = useMemo(() => createClient(), [])
  const [open, setOpen] = useState(false)
  const [fixed, setFixed] = useState(false)
  const [search, setSearch] = useState('')
  const [found, setFound] = useState<Candidate[]>([])
  const [pick, setPick] = useState<Candidate | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open || fixed) return
    const term = search.trim()
    if (term.length < 2) {
      setFound([])
      return
    }
    let gone = false // a later letter was typed: this answer is not wanted any more
    const t = setTimeout(async () => {
      const { data } = await portalCompanyCandidates(supabase, { p_q: term })
      if (!gone) setFound((data || []) as Candidate[])
    }, 250)
    return () => {
      gone = true
      clearTimeout(t)
    }
  }, [search, open, fixed, supabase])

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
    const { data, error } = await makePortalCompany(supabase, { p_company: pick.id, p_type: 'client' })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(becameText(data as Parameters<typeof becameText>[0]))
    setOpen(false)
    onMade(pick.id)
  }
  return {
    ...{ open, fixed, search, find, found, pick, setPick, busy, start, make },
    close: () => setOpen(false),
  }
}
export type MakePortal = ReturnType<typeof useMakePortal>
