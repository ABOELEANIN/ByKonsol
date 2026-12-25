'use client'

import { useT } from '@/infra/i18n/client'
import { exo, C } from '@/shared/ui/kit'
import { DocsTicks } from './DocsTicks'
import { cleanHtml } from './DocsLibraryParts'
import type { Full, Sec } from './DocsLibraryParts'
import { DOC_CARD } from './docsLibraryCss'
import type { DocsLibraryModel } from './useDocsLibrary'

const shown = (s: Sec) => s.to_customers || s.to_users || s.to_admins

function Heading({ s, page }: { s: Sec; page: boolean }) {
  const t = useT()
  const sub = s.level === 3
  const isIntro = s.level === 1 && s.heading === 'Introduction'
  return (
    <div
      style={{
        fontFamily: exo,
        fontWeight: 700,
        color: sub ? C.muted : C.text,
        fontSize: sub ? 14 : 16,
        paddingInlineStart: sub ? 14 : 0,
      }}
    >
      {page ? t('Whole page') : isIntro ? t('Introduction') : s.heading}
    </div>
  )
}
const PageFrame = ({ title, body }: { title: string; body: string }) => (
  <iframe
    title={title}
    sandbox="allow-scripts allow-popups"
    srcDoc={body}
    style={{
      width: '100%',
      height: 'calc(100vh - 160px)',
      minHeight: 520,
      border: `1px solid ${C.border}`,
      borderRadius: 6,
      background: '#fff',
    }}
  />
)

function Content({ full: { kind, title }, body }: { full: Full; body: Sec['body'] }) {
  if (kind === 'text') return <div className="byk-doc" dangerouslySetInnerHTML={{ __html: cleanHtml(body) }} />
  return kind === 'page' && body ? <PageFrame title={title} body={body} /> : null
}

function Section({ m, full, s }: { m: DocsLibraryModel; full: Full; s: Sec }) {
  const { canPublish } = m
  const page = full.kind === 'page'
  return (
    <div
      id={'s' + s.sort_order}
      style={{
        ...DOC_CARD,
        padding: full.kind === 'text' ? '14px 18px' : 10,
        marginBottom: 12,
        opacity: canPublish && !shown(s) ? 0.82 : 1,
      }}
    >
      {(canPublish || !page) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: s.body ? 8 : 0 }}>
          <Heading s={s} page={page} />
          <span style={{ flex: 1 }} />
          {canPublish && <DocsTicks m={m} secs={[s]} />}
        </div>
      )}
      <Content full={full} body={s.body} />
    </div>
  )
}

/** The open document to read: its sections, or a whole page in a closed frame. */
export function DocsReader({ m, full }: { m: DocsLibraryModel; full: Full }) {
  return (
    <div>
      {full.sections.map(s => (
        <Section key={s.id} m={m} full={full} s={s} />
      ))}
    </div>
  )
}
