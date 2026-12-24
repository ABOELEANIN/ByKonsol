'use client'
import { useRef, useState, type RefObject } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, errMsg } from '@/shared/ui/kit'
import { docSettingsGet } from '../data/documents'
import { currentUserName, printHtml, renderDocument, type DocSettings } from '../lib/doc-letterhead'
import { paperHtml } from '../lib/paper'

const WORDS = ['Page', 'of', 'Printed', 'Printed by']

/** Prints what a part of the page shows on the paper of the organization: its header, footer and stamp from DOCUMENT SETTINGS */
export function PrintButton({
  area,
  title,
  flash,
}: {
  area: RefObject<HTMLElement | null>
  title: string
  flash: (msg: string, ok?: boolean) => void
}) {
  const words = useRef<HTMLSpanElement>(null)
  const [busy, setBusy] = useState(false)

  async function print() {
    // opened before anything is asked for: a browser only lets a click open a window
    const paper = window.open('', '_blank')
    if (!paper) return flash('Allow pop-ups for this site to print', false)
    setBusy(true)
    const db = createClient()
    const [{ data, error }, printedBy] = await Promise.all([docSettingsGet(db, {}), currentUserName(db)])
    setBusy(false)
    if (error || !area.current) {
      paper.close()
      return flash(errMsg(error), false)
    }
    // the words as the page shows them, in the language of the person
    const [name, page, of, printed, by] = [...(words.current?.children ?? [])].map(w => w.textContent || '')
    const { lang, dir } = document.documentElement
    const settings = (data as { settings?: DocSettings } | null)?.settings
    const html = renderDocument(
      { ...settings, orient: 'landscape', dir: dir === 'rtl' ? 'rtl' : settings?.dir },
      { title: name, bodyHtml: paperHtml(area.current), lang, printedBy, labels: { page, of, printed, by } },
    )
    printHtml(html, paper)
  }
  return (
    <>
      <span hidden ref={words}>
        {[title, ...WORDS].map(w => (
          <span key={w}>{w}</span>
        ))}
      </span>
      <Btn small variant="ghost" disabled={busy} onClick={() => void print()}>
        PRINT
      </Btn>
    </>
  )
}
