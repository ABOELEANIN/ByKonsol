'use client'

import { useT } from '@/infra/i18n/client'
import { exo, C } from '@/shared/ui/kit'
import { DocsTicks } from './DocsTicks'
import type { Full } from './DocsLibraryParts'
import type { DocsLibraryModel } from './useDocsLibrary'

/** The other documents of the group, the title, how to look at it, and publishing it as a whole. */
export function DocsHeader({ m, full }: { m: DocsLibraryModel; full: Full }) {
  const t = useT()
  const { curGroup, code, setCode, view, setView, canPublish } = m
  return (
    <>
      {curGroup && curGroup.docs.length > 1 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          {curGroup.docs.map(d => (
            <button
              key={d.code}
              type="button"
              onClick={() => setCode(d.code)}
              style={{
                fontFamily: exo,
                fontSize: 12,
                fontWeight: 600,
                padding: '6px 12px',
                borderRadius: 16,
                cursor: 'pointer',
                border: `1px solid ${d.code === code ? C.blue : C.border}`,
                background: d.code === code ? 'rgba(56,189,248,0.14)' : 'transparent',
                color: d.code === code ? C.text : C.muted,
              }}
            >
              {t(d.title)}
            </button>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ fontFamily: exo, fontSize: 22, fontWeight: 700, color: C.text }}>{t(full.title)}</div>
        <span style={{ flex: 1 }} />
        {full.kind === 'text' &&
          (['read', 'present'] as const).map(v => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              style={{
                fontFamily: exo,
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.06em',
                padding: '5px 10px',
                borderRadius: 4,
                cursor: 'pointer',
                border: `1px solid ${view === v ? C.blue : C.border}`,
                background: view === v ? 'rgba(56,189,248,0.14)' : 'transparent',
                color: view === v ? C.text : C.muted,
              }}
            >
              {v === 'read' ? t('READ') : t('PRESENTATION')}
            </button>
          ))}
        {((full.kind === 'text' && view === 'present') || full.kind === 'slides') && (
          <button
            type="button"
            onClick={() => window.print()}
            style={{
              fontFamily: exo,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.06em',
              padding: '5px 10px',
              borderRadius: 4,
              cursor: 'pointer',
              border: `1px solid ${C.green}`,
              background: 'transparent',
              color: C.green,
            }}
          >
            {t('DOWNLOAD PDF')}
          </button>
        )}
        {canPublish && (
          <>
            <span style={{ fontFamily: exo, fontSize: 12, color: C.muted }}>{t('Whole document')}</span>
            <DocsTicks m={m} secs={full.sections} />
          </>
        )}
      </div>
    </>
  )
}
