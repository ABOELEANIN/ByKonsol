'use client'
import { useEffect, useRef } from 'react'
import { usePathname, useRouter } from '@/shared/lib/nav'

// Pages the browser already showed in the last 5 minutes open at once from its memory (next.config.js staleTimes),
// then this asks the server for the fresh page behind it, so nothing stays old (21 Dec 2026).
const KEEP_MS = 5 * 60_000

export default function RefreshOnReturn() {
  const path = usePathname() || '/'
  const router = useRouter()
  const seen = useRef(new Map<string, number>())
  useEffect(() => {
    const now = Date.now()
    const t = seen.current.get(path)
    seen.current.set(path, now)
    if (t && now - t < KEEP_MS) {
      const h = setTimeout(() => router.refresh(), 50)
      return () => clearTimeout(h)
    }
  }, [path, router])
  return null
}
