import { useCallback, useEffect, useRef, useState } from 'react'
import { errMsg } from '@/shared/ui/kit'

type Answer<T> = { rows: T[] | null; why: string }

/**
 * A list that belongs to one question. Null while it is asked; an answer to an earlier question is not shown.
 * `ask` is null while there is nothing to ask; it changes when the question changes.
 */
export function useAnswer<T>(ask: (() => PromiseLike<{ data: T[] | null; error: unknown }>) | null, wait = 0) {
  const [answer, setAnswer] = useState<Answer<T>>({ rows: null, why: '' })
  const nth = useRef(0)
  const again = useCallback(() => {
    const mine = ++nth.current
    setAnswer({ rows: null, why: '' })
    if (!ask) return
    ask().then(({ data, error }) => {
      if (mine !== nth.current) return
      setAnswer(error ? { rows: null, why: errMsg(error) } : { rows: data ?? [], why: '' })
    })
  }, [ask])
  useEffect(() => {
    nth.current++
    setAnswer({ rows: null, why: '' })
    const t = setTimeout(again, wait)
    return () => clearTimeout(t)
  }, [again, wait])
  return { ...answer, again }
}
