'use client'

import { useT } from '@/infra/i18n/client'
import { mono } from '@/shared/ui/kit'
import { AUDS, Tick } from './DocsLibraryParts'
import type { Sec } from './DocsLibraryParts'
import type { DocsLibraryModel } from './useDocsLibrary'

/** One box per audience for some sections: ticked, empty or partly ticked. */
export function DocsTicks({ m, secs, small = false }: { m: DocsLibraryModel; secs: Sec[]; small?: boolean }) {
  const t = useT()
  const { busy, publish } = m
  return (
    <span
      style={{ display: 'inline-flex', gap: small ? 6 : 10, alignItems: 'center' }}
      role="presentation"
      onClick={e => e.stopPropagation()}
    >
      {AUDS.map(a => {
        const n = secs.filter(s => s[a.col]).length
        return (
          <label
            key={a.key}
            title={`${t(a.label)}: ${t(a.who)}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
              fontFamily: mono,
              fontSize: 10,
              color: a.color,
              cursor: 'pointer',
            }}
          >
            <Tick
              on={n > 0 && n === secs.length}
              some={n > 0}
              color={a.color}
              disabled={busy}
              title={`${t(a.label)}: ${t(a.who)}`}
              onChange={v =>
                publish(
                  secs.map(s => s.id),
                  a.key,
                  v,
                )
              }
            />
            {a.short}
          </label>
        )
      })}
    </span>
  )
}
