'use client'
// What the portal search knows and does: the words, the finds, the keys, and the last searches.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@/shared/lib/nav'
import { SEARCH_RECENT_KEY as RECENT_KEY } from '@/infra/cache/privateKeys'
import type { Hit } from './places'
import { rowsOf } from '@/shared/lib/answers'
import { completionOf, findHits, groupHits, withRecent, type Answer } from './rules'

/** Asks the server a moment after the last key. */
function useServerHits(term: string) {
  const [answer, setAnswer] = useState<Answer>({ words: '', hits: [] })
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
    if (term.length < 2) {
      setAnswer({ words: '', hits: [] })
      setLoading(false)
      return
    }
    setLoading(true)
    const ctl = new AbortController()
    const t = setTimeout(async () => {
      const hits = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctl.signal })
        .then(async r => (r.ok ? rowsOf<Hit>((await r.json()).hits) : null))
        .catch(() => null)
      if (ctl.signal.aborted) return // other words are typed by now
      setFailed(!hits) // no answer is not "nothing found"
      setAnswer({ words: term, hits: hits ?? [] })
      setLoading(false)
    }, 180)
    return () => {
      clearTimeout(t)
      ctl.abort()
    }
  }, [term])
  return { answer, loading, failed }
}

function useRecent() {
  const [recent, setRecent] = useState<string[]>([])
  useEffect(() => {
    try {
      setRecent(rowsOf(JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')))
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

const isTyping = (el: HTMLElement | null) => /input|textarea|select/i.test(el?.tagName || '') || el?.isContentEditable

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
      if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') ||
        (e.key === '/' && !isTyping(e.target as HTMLElement | null))
      ) {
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
  const { answer, loading, failed } = useServerHits(needle)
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

  const atEnd = () => box.current?.selectionStart === q.length
  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if ((e.key === 'Tab' || (e.key === 'ArrowRight' && atEnd())) && completion) {
      e.preventDefault()
      setQ(q + completion)
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive(a => Math.max(0, Math.min(a + 1, flat.length - 1)))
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
    ...{ recent, needle, loading, failed, hits, groups, flat, completion, go, onKeyDown },
  }
}
export type Search = ReturnType<typeof useGlobalSearch>
