'use client'
// What the portal search knows and does: the words, the finds, the keys, and the last searches.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { SEARCH_RECENT_KEY as RECENT_KEY } from '@/infra/cache/privateKeys'
import type { Hit } from './places'
import { completionOf, findHits, groupHits, withRecent, type Answer } from './rules'

/** Asks the server a moment after the last key. */
function useServerHits(term: string) {
  const [answer, setAnswer] = useState<Answer>({ words: '', hits: [] })
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (term.length < 2) {
      setAnswer({ words: '', hits: [] })
      setLoading(false)
      return
    }
    setLoading(true)
    const ctl = new AbortController()
    const t = setTimeout(async () => {
      const hits = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctl.signal })
        .then(r => r.json())
        .then((j: { hits?: Hit[] }) => j.hits || [])
        .catch(() => [])
      if (ctl.signal.aborted) return // other words are typed by now
      setAnswer({ words: term, hits })
      setLoading(false)
    }, 180)
    return () => {
      clearTimeout(t)
      ctl.abort()
    }
  }, [term])
  return { answer, loading }
}

function useRecent() {
  const [recent, setRecent] = useState<string[]>([])
  useEffect(() => {
    try {
      setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'))
    } catch {
      /* storage unavailable */
    }
  }, [])
  function remember(term: string) {
    if (!term) return
    const next = withRecent(recent, term)
    setRecent(next)
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next))
    } catch {
      /* storage unavailable */
    }
  }
  return { recent, remember }
}

export function useGlobalSearch() {
  const router = useRouter()
  const box = useRef<HTMLInputElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState('all')
  const [active, setActive] = useState(0)
  const { recent, remember } = useRecent()

  // Ctrl/⌘ K or / focuses the search from anywhere
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing =
        /input|textarea|select/i.test((e.target as HTMLElement)?.tagName || '') ||
        (e.target as HTMLElement)?.isContentEditable
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
        e.preventDefault()
        box.current?.focus()
        setOpen(true)
      }
    }
    const onClick = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [])

  const needle = q.trim().toLowerCase()
  const { answer, loading } = useServerHits(needle)
  const hits = useMemo(() => findHits(needle, answer, scope), [needle, answer, scope])
  const groups = useMemo(() => groupHits(hits), [hits])
  const flat = useMemo(() => groups.flatMap(g => g.items), [groups])
  const completion = useMemo(() => completionOf(q, hits), [hits, q])
  useEffect(() => {
    setActive(0)
  }, [needle, scope])

  function close() {
    setOpen(false)
    box.current?.blur()
  }
  function go(h: Hit) {
    remember(q.trim())
    setQ('')
    close()
    router.push(h.href)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if ((e.key === 'Tab' || (e.key === 'ArrowRight' && box.current?.selectionStart === q.length)) && completion) {
      e.preventDefault()
      setQ(q + completion)
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive(a => Math.min(a + 1, flat.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive(a => Math.max(a - 1, 0))
    } else if (e.key === 'Enter' && flat[active]) {
      e.preventDefault()
      go(flat[active])
    } else if (e.key === 'Escape') {
      close()
    }
  }

  return {
    ...{ box, wrap, q, setQ, open, setOpen, scope, setScope, active, setActive },
    ...{ recent, needle, loading, hits, groups, flat, completion, go, onKeyDown },
  }
}
export type Search = ReturnType<typeof useGlobalSearch>
