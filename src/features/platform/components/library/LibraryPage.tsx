'use client'
import type { ReactNode } from 'react'
import { useT } from '@/infra/i18n/client'
import { Btn, C, Input, PageHeader, exo } from '@/shared/ui/kit'

/** The frame of ICON LIBRARY and APP GRAPHICS SETTINGS: title, search, and what to say until the uploads are read */
export function LibraryPage({
  title,
  sub,
  hint,
  typed,
  onType,
  ready,
  failed,
  onRetry,
  children,
}: {
  title: string
  sub: string
  hint: string
  typed: string
  onType: (typed: string) => void
  ready: boolean
  failed: string
  onRetry: () => void
  children: ReactNode
}) {
  const t = useT()
  if (!ready)
    return (
      <div style={{ padding: 32, fontFamily: exo, color: C.muted }}>
        {failed ? (
          <>
            <span role="alert">{failed}</span>{' '}
            <Btn small variant="ghost" onClick={onRetry}>
              {t('Try again')}
            </Btn>
          </>
        ) : (
          t('Loading…')
        )}
      </div>
    )
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader kicker="PLATFORM" title={title} sub={sub} />
      <div style={{ maxWidth: 360, marginBottom: 20 }}>
        <Input
          type="search"
          value={typed}
          onChange={e => onType(e.target.value)}
          placeholder={t(hint)}
          aria-label={t(hint)}
        />
      </div>
      {children}
    </div>
  )
}
