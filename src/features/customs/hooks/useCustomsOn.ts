'use client'
// Apart from the cards, so that the side menu does not load them.
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { modulesGet } from '../data/customs'
import type { Mod } from '../lib/modules'

/** Sidebar / pages: is Customs switched on for the signed-in company? */
export function useCustomsOn() {
  const [on, setOn] = useState(false)
  useEffect(() => {
    let off = false
    const read = () =>
      modulesGet(createClient(), { p_company: null }).then(({ data }) => {
        if (off || !data) return
        setOn(
          !(data.off || []).includes('CST') && !!(data.modules || []).find((m: Mod) => m.code === 'CST' && m.enabled),
        )
      })
    read()
    window.addEventListener('byk-modules-changed', read)
    return () => {
      off = true
      window.removeEventListener('byk-modules-changed', read)
    }
  }, [])
  return on
}
