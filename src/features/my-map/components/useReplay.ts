import type React from 'react'
import { useEffect } from 'react'
import { myMapReplay } from '../data/map'
import type { ReplayData } from './Replay'
import type { Db } from '@/infra/supabase/types'

type UseReplayIn = {
  supabase: Db
  company: string
  view: '3D' | '2D'
  replayOn: boolean
  rp: ReplayData | null
  setRp: React.Dispatch<React.SetStateAction<ReplayData | null>>
  rHours: number
  rSpeed: number
  rPlaying: boolean
  setRPlaying: React.Dispatch<React.SetStateAction<boolean>>
  setRt: React.Dispatch<React.SetStateAction<number>>
  setRLoading: React.Dispatch<React.SetStateAction<boolean>>
  setRErr: React.Dispatch<React.SetStateAction<string>>
  rtRef: React.RefObject<number>
}

export function useReplay(p: UseReplayIn) {
  const {
    supabase,
    company,
    view,
    replayOn,
    rp,
    setRp,
    rHours,
    rSpeed,
    rPlaying,
    setRPlaying,
    setRt,
    setRLoading,
    setRErr,
    rtRef,
  } = p
  // replay: load the history of the chosen period, start at its beginning and play
  useEffect(() => {
    if (!replayOn) {
      setRp(null)
      setRPlaying(false)
      setRErr('')
      return
    }
    let gone = false
    setRLoading(true)
    setRErr('')
    setRPlaying(false)
    myMapReplay(supabase, {
      p_company: company || null,
      p_hours: rHours,
      p_step_min: rHours <= 24 ? 10 : rHours <= 72 ? 30 : 60,
    }).then((res: { data: unknown; error: { message: string } | null }) => {
      const { data: d, error } = res
      if (gone) return
      setRLoading(false)
      if (error) {
        setRp(null) // the history of the period chosen before is not the one asked for now
        setRErr(error.message)
        return
      }
      const r = d as ReplayData
      setRp(r)
      rtRef.current = Date.parse(r.from)
      setRt(rtRef.current)
      setRPlaying(true)
    })
    return () => {
      gone = true
    }
  }, [replayOn, rHours, company, supabase, rtRef, setRErr, setRLoading, setRPlaying, setRp, setRt])
  useEffect(() => {
    if (!rPlaying || !rp) return
    let raf = 0,
      last = performance.now(),
      shown = 0
    const end = Date.parse(rp.to)
    const tick = (now: number) => {
      rtRef.current = Math.min(end, rtRef.current + (now - last) * rSpeed * 3600)
      last = now
      if (now - shown > (view === '3D' ? 90 : 250) || rtRef.current >= end) {
        shown = now
        setRt(rtRef.current)
      }
      if (rtRef.current >= end) {
        setRPlaying(false)
        return
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [rPlaying, rp, rSpeed, view, rtRef, setRPlaying, setRt])
}
