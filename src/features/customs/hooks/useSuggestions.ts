'use client'
import { useCallback, useRef, useState } from 'react'
import type { Opt } from '../lib/customs'

/** Suggestions while somebody types: only the answer to the newest text is shown */
export function useSuggestions(ask: (text: string) => Promise<Opt[]>, worthAsking: (text: string) => boolean) {
  const [options, setOptions] = useState<Opt[]>([])
  const round = useRef(0)
  const find = useCallback(
    async (text: string) => {
      if (!worthAsking(text)) return
      const mine = ++round.current
      const found = await ask(text)
      if (mine === round.current) setOptions(found)
    },
    [ask, worthAsking],
  )
  return { options, find }
}
