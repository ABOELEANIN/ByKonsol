import { useEffect, useRef, useState } from 'react'
import { hash, labelsOf, pageKey, type Meta } from '@/shared/lib/tableLayout'
import { bindHeader, headerCells, type Kit } from './headerEvents'

/** Finds the tables of the page, tags them with their key and wires their header cells. */
export function useTables(path: string, { prefOf, update }: Pick<Kit, 'prefOf' | 'update'>) {
  const [metas, setMetas] = useState<Meta[]>([])
  const found = useRef(new Map<string, Meta>())
  const bound = useRef(new WeakSet<Element>())

  useEffect(() => {
    const root = document.querySelector('.byk-main')
    if (!root) return
    const page = pageKey(path)
    const kit: Kit = { metaOf: t => found.current.get(t.getAttribute('data-tk') || ''), prefOf, update }

    const scan = () => {
      const now: Meta[] = []
      const counts: Record<string, number> = {}
      root.querySelectorAll('table').forEach(t => {
        const cells = headerCells(t)
        if (!cells) {
          t.removeAttribute('data-tk')
          return
        }
        const labels = labelsOf(cells.map(c => c.textContent || ''))
        const base = page + '|' + labels.join('¦')
        counts[base] = (counts[base] || 0) + 1
        const h = hash(base + (counts[base] > 1 ? '#' + counts[base] : ''))
        if (t.getAttribute('data-tk') !== h) t.setAttribute('data-tk', h)
        now.push({ h, labels })
        for (const th of cells) {
          if (bound.current.has(th)) continue
          bound.current.add(th)
          bindHeader(th, kit)
        }
      })
      const before = found.current
      const same =
        before.size === new Set(now.map(m => m.h)).size &&
        now.every(m => before.get(m.h)?.labels.join('¦') === m.labels.join('¦'))
      found.current = new Map(now.map(m => [m.h, m]))
      if (!same) setMetas(now)
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    scan()
    const mo = new MutationObserver(() => {
      clearTimeout(timer)
      timer = setTimeout(scan, 120)
    })
    mo.observe(root, { childList: true, subtree: true })
    return () => {
      mo.disconnect()
      clearTimeout(timer)
    }
  }, [path, prefOf, update])

  return metas
}
