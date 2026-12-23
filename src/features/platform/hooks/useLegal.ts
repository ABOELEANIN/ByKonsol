'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errMsg } from '@/shared/ui/kit'
import { lexDashboard, lexGlossary, lexMarkSeen, lexQuestionAdd } from '../data/platform'
import type { Dash, LegalRow } from '../components/legal/legal-shared'

/** The legal registry page: its numbers and lists, the glossary, and the two things a person can do on the page itself. */
export function useLegal(flash: (m: string, ok?: boolean) => void) {
  const supabase = useMemo(() => createClient(), [])
  const [d, setD] = useState<Dash | null>(null)
  const [failed, setFailed] = useState('')
  const [glossary, setGlossary] = useState<LegalRow[] | null>(null)
  const [ask, setAsk] = useState('')
  const [asking, setAsking] = useState(false)
  const round = useRef(0)

  const load = useCallback(async () => {
    const mine = ++round.current
    const { data, error } = await lexDashboard(supabase)
    if (mine !== round.current) return
    setFailed(error ? errMsg(error) : '')
    if (error) flash(errMsg(error), false)
    else setD(data)
  }, [flash, supabase])
  useEffect(() => {
    load()
  }, [load])

  const markSeen = async () => {
    const { error } = await lexMarkSeen(supabase)
    if (error) flash(errMsg(error), false)
    else load()
  }
  const loadGlossary = async () => {
    const { data, error } = await lexGlossary(supabase)
    if (error) flash(errMsg(error), false)
    else setGlossary(data || [])
  }
  const addQuestion = async () => {
    setAsking(true)
    const { error } = await lexQuestionAdd(supabase, { p_question: ask, p_would_answer: null })
    setAsking(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setAsk(now => (now === ask ? '' : now)) // the next question may be there already
    flash('Question queued at the top for the next run')
    load()
  }
  return { supabase, d, failed, load, markSeen, glossary, loadGlossary, ask, setAsk, asking, addQuestion }
}

export type Legal = ReturnType<typeof useLegal>
