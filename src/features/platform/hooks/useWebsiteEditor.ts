'use client'
import { useEffect, useMemo, useState } from 'react'
import { DEFAULT_CONTENT, normalize, type LandingContent } from '@/components/landing/content'
import { createClient } from '@/infra/supabase/client'
import { useBriefly } from '@/shared/ui/useBriefly'
import { publishSite } from '../data/platform'
import { siteContent, siteContentUpdatedAt } from '../data/site'
import { keepDraft, readDraft } from '../lib/pageDraft'
import { samePage } from '../lib/pageHistory'
import { usePageHistory } from './usePageHistory'

type Published = { page: LandingContent; at: string | null; by: string | null }

/** The home page of the website while it is edited: what is live, the draft in this browser, and publishing. */
export function useWebsiteEditor(initial: unknown, publishedAt: string | null, publishedBy: string | null) {
  const supabase = useMemo(() => createClient(), [])
  const [live, setLive] = useState<Published>(() => ({ page: normalize(initial), at: publishedAt, by: publishedBy }))
  const history = usePageHistory(live.page)
  const { c, set, start } = history
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, show] = useBriefly<{ text: string; ok: boolean }>(5000)
  const flash = (text: string, ok = true) => show({ text, ok })

  // Always start from what is live now (fresh from the database, not a cached page),
  // and bring back a browser draft only if it was started from that same published version.
  useEffect(() => {
    let off = false
    ;(async () => {
      const { data, error } = await siteContent(supabase, 'landing')
      if (off) return
      const at = data ? data.updated_at : live.at
      const page = data ? normalize(data.content) : live.page
      if (at !== live.at || !samePage(page, live.page)) {
        setLive({ page, at, by: at === live.at ? live.by : null })
        start(page)
      }
      const kept = readDraft(at)
      const draft = kept.page ? normalize(kept.page) : page
      if (!samePage(draft, page)) {
        start(draft)
        flash('Your unpublished changes from last time are back. Publish them or discard them.')
      }
      // without an answer the version on the screen may be an old one: a draft of the newest version is left alone
      setReady(!(error && kept.other))
    })()
    return () => {
      off = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load the draft once when the editor opens
  }, [])
  const dirty = !samePage(c, live.page)
  useEffect(() => {
    if (ready) keepDraft(live.at, dirty ? c : null)
  }, [ready, c, dirty, live.at])

  /** The reason why nothing was published, or null when it was, or when the person said no. */
  async function send(): Promise<string | null> {
    const { data: cur, error: unknown } = await siteContentUpdatedAt(supabase, 'landing')
    // without this answer nobody would hear that a newer version is replaced
    if (unknown) return unknown.message
    if (
      cur?.updated_at &&
      cur.updated_at !== live.at &&
      !window.confirm(
        'The website was published again (from another tab or device) after you opened this editor. Publishing now replaces that version with what you see here. Continue?',
      )
    )
      return null
    const { data, error } = await publishSite(supabase, { p_key: 'landing', p_content: c })
    if (error) return error.message
    setLive({ page: c, at: String(data), by: 'you' })
    flash('Published. The website shows these changes now.')
    return null
  }
  async function publish() {
    if (busy) return
    setBusy(true)
    const problem = await send()
    setBusy(false)
    if (problem) flash(`Not published: ${problem}`, false)
  }
  function discard() {
    if (window.confirm('Throw away all changes since the last publish?')) set(() => live.page)
  }
  function resetToOriginal() {
    const sure = window.confirm(
      'Replace the whole page with the original MyLogistics design? You can still undo, and nothing changes on the website until you publish.',
    )
    if (sure) set(() => DEFAULT_CONTENT)
    return sure
  }
  return { ...history, live, dirty, busy, note, flash, publish, discard, resetToOriginal }
}
export type WebsiteModel = ReturnType<typeof useWebsiteEditor>
