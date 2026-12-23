'use client'

import { useT } from '@/infra/i18n/client'
import { exo, C } from '@/shared/ui/kit'
import { DOC_CARD } from './docsLibraryCss'
import type { DocsLibraryModel } from './useDocsLibrary'

/** The search field, the groups of documents and, for the owner, the automatic update. */
export function DocsNav({ m }: { m: DocsLibraryModel }) {
  const t = useT()
  const { q, setQ, groups, code, setCode, canPublish, watch, busy, checkNow } = m
  return (
    <div
      className="byk-docs-nav"
      style={{
        ...DOC_CARD,
        width: 280,
        maxWidth: '100%',
        flexShrink: 0,
        padding: 10,
        position: 'sticky',
        top: 70,
        maxHeight: 'calc(100vh - 90px)',
        overflowY: 'auto',
      }}
    >
      <input
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder={t('Search documents')}
        aria-label={t('Search documents')}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          background: 'transparent',
          color: C.text,
          border: `1px solid ${C.border}`,
          borderRadius: 4,
          fontFamily: exo,
          fontSize: 12,
          padding: '6px 8px',
          marginBottom: 8,
        }}
      />
      {groups.map(g => {
        const active = g.docs.some(d => d.code === code)
        const go = () => {
          if (!active) setCode(g.docs[0].code)
        }
        return (
          <div
            key={g.no}
            onClick={go}
            role="button"
            tabIndex={0}
            onKeyDown={e => {
              if (e.key === 'Enter') go()
            }}
            style={{
              padding: '9px 10px',
              marginBottom: 2,
              borderRadius: 6,
              cursor: 'pointer',
              fontFamily: exo,
              fontSize: 13,
              fontWeight: 700,
              letterSpacing: '0.04em',
              color: active ? C.text : C.muted,
              background: active ? 'rgba(56,189,248,0.10)' : 'transparent',
              borderLeft: `3px solid ${active ? C.blue : 'transparent'}`,
            }}
          >
            {g.no}. {t(g.title).toUpperCase()}
          </div>
        )
      })}
      {canPublish && (
        <div
          style={{
            marginTop: 10,
            paddingTop: 10,
            borderTop: `1px solid ${C.border}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            fontFamily: exo,
          }}
        >
          <span style={{ color: C.faint, fontSize: 11, lineHeight: 1.5 }}>
            {t('Automatic update')}:{' '}
            {watch?.last_run_at ? new Date(watch.last_run_at).toLocaleString() : t('not run yet')}
            {watch && watch.open > 0
              ? ` · ${t('running')} (${watch.open})`
              : watch?.last_run_at
                ? ` · ${watch.changed} ${t('changed')}, ${watch.added} ${t('added')}`
                : ''}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={checkNow}
            style={{
              alignSelf: 'flex-start',
              fontFamily: exo,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.06em',
              padding: '5px 10px',
              borderRadius: 4,
              cursor: 'pointer',
              border: `1px solid ${C.blue}`,
              background: 'transparent',
              color: C.blue,
            }}
          >
            {t('CHECK NOW')}
          </button>
        </div>
      )}
    </div>
  )
}
