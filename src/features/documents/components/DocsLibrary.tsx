'use client'

import { useT } from '@/infra/i18n/client'
import { exo, C, PageHeader, Panel } from '@/shared/ui/kit'
import { LiveMap } from './DocsLibraryParts'
import { DOCS_CSS } from './docsLibraryCss'
import { DocsHeader } from './DocsHeader'
import { DocsNav } from './DocsNav'
import { DocsPresentation } from './DocsPresentation'
import { DocsReader } from './DocsReader'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { useDocsLibrary, type DocsLibraryModel } from './useDocsLibrary'

/** The document that is open, while it is read, or why it could not be read */
function OpenDocument({ m }: { m: DocsLibraryModel }) {
  const t = useT()
  const { full, view, failed } = m
  if (failed.full) return <NoAnswer why={failed.full} again={m.readAgain} />
  if (!full) return <div style={{ padding: 32, fontFamily: exo, color: C.muted }}>{t('Loading…')}</div>
  const slides = full.kind === 'slides' || (full.kind === 'text' && view === 'present')
  return (
    <div>
      <DocsHeader m={m} full={full} />
      {full.kind === 'live' && <LiveMap />}
      {slides && <DocsPresentation m={m} full={full} />}
      {full.kind !== 'live' && !slides && <DocsReader m={m} full={full} />}
      <style>{DOCS_CSS}</style>
    </div>
  )
}

export default function DocsLibrary() {
  const t = useT()
  const m = useDocsLibrary()
  const { docs, toast, canPublish, body, failed } = m
  if (failed.list && !docs) return <NoAnswer why={failed.list} again={m.load} />
  if (!docs) return <div style={{ padding: 32, fontFamily: exo, color: C.muted }}>{t('Loading…')}</div>

  return (
    <div className="byk-edge">
      {toast}
      <PageHeader
        kicker="LIBRARY"
        title="DOCUMENTATION"
        sub={
          canPublish
            ? 'EVERY MYLOGISTICS DOCUMENT. TICK A BOX TO PUBLISH A WHOLE DOCUMENT OR ONE SECTION'
            : 'MYLOGISTICS GUIDES AND DOCUMENTS SHARED WITH YOU'
        }
      />
      {!docs.length ? (
        <Panel>
          <div style={{ padding: 24, fontFamily: exo, color: C.muted }}>
            {t('No documents have been shared with you yet.')}
          </div>
        </Panel>
      ) : (
        <div
          className="byk-docs-split"
          style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}
        >
          <DocsNav m={m} />
          <div ref={body} className="byk-docs-body" style={{ flex: 1, minWidth: 320 }}>
            <OpenDocument m={m} />
          </div>
        </div>
      )}
    </div>
  )
}
