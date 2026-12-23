'use client'

import { useT } from '@/infra/i18n/client'
import { exo, C } from '@/shared/ui/kit'
import { DocsTicks } from './DocsTicks'
import { cleanHtml } from './DocsLibraryParts'
import type { Full, Sec } from './DocsLibraryParts'
import { DOC_CARD } from './docsLibraryCss'
import type { DocsLibraryModel } from './useDocsLibrary'

const shown = (s: Sec) => s.to_customers || s.to_users || s.to_admins

/** The open document to read: its sections, or a whole page in a closed frame. */
export function DocsReader({ m, full }: { m: DocsLibraryModel; full: Full }) {
  const t = useT()
  const { canPublish } = m
  return (
    <div>
      {full.sections.map(s => (
        <div
          key={s.id}
          id={'s' + s.sort_order}
          style={{
            ...DOC_CARD,
            padding: full.kind === 'text' ? '14px 18px' : 10,
            marginBottom: 12,
            opacity: canPublish && !shown(s) ? 0.82 : 1,
          }}
        >
          {(canPublish || full.kind !== 'page') && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: s.body ? 8 : 0 }}>
              <div
                style={{
                  fontFamily: exo,
                  fontWeight: 700,
                  color: s.level === 3 ? C.muted : C.text,
                  fontSize: s.level === 3 ? 14 : 16,
                  paddingLeft: s.level === 3 ? 14 : 0,
                }}
              >
                {full.kind === 'page'
                  ? t('Whole page')
                  : s.level === 1 && s.heading === 'Introduction'
                    ? t('Introduction')
                    : s.heading}
              </div>
              <span style={{ flex: 1 }} />
              {canPublish && <DocsTicks m={m} secs={[s]} />}
            </div>
          )}
          {full.kind === 'text' && <div className="byk-doc" dangerouslySetInnerHTML={{ __html: cleanHtml(s.body) }} />}
          {full.kind === 'page' && s.body && (
            <iframe
              title={full.title}
              sandbox="allow-scripts allow-popups"
              srcDoc={s.body}
              style={{
                width: '100%',
                height: 'calc(100vh - 160px)',
                minHeight: 520,
                border: `1px solid ${C.border}`,
                borderRadius: 6,
                background: '#fff',
              }}
            />
          )}
        </div>
      ))}
    </div>
  )
}
