'use client'
import { useBriefly } from '@/shared/ui/useBriefly'

/** Copies a text and says so for a moment. Without the clipboard nothing is said: the text stays there to be copied by hand. */
export function useCopy(text: string) {
  const [copied, say] = useBriefly<true>(1500)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      say(true)
    } catch {}
  }
  return { copied: !!copied, copy }
}
