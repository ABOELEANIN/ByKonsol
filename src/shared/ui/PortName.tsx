'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { unlocodeSearch } from '@/shared/data/reference'
import { rowsOf } from '@/shared/lib/answers'

type Place = { code: string; name: string; country: string; country_name: string | null }

/** A place of UN/LOCODE as CODE · Name (Country); the code alone until its name is read */
export function PortName({ code }: { code: string | null }) {
  const [place, setPlace] = useState<Place | null>(null)
  useEffect(() => {
    let off = false
    if (code)
      void unlocodeSearch(createClient(), { p_q: code, p_limit: 5 }).then(answer => {
        if (!off) setPlace(rowsOf<Place>(answer.data).find(p => p.code === code) ?? null)
      })
    return () => {
      off = true
    }
  }, [code])
  if (!code) return <>—</>
  if (place?.code !== code) return <>{code}</>
  return <>{`${code} · ${place.name} (${place.country_name || place.country})`}</>
}
