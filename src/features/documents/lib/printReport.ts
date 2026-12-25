import { createClient } from '@/infra/supabase/client'
import { speaker } from '@/infra/i18n/speaker'
import { errMsg } from '@/shared/ui/kit'
import { docSettingsGet } from '../data/documents'
import { currentUserName, esc, frameFor, printHtml, renderDocument, type DocSettings } from './doc-letterhead'

/** Text that a person typed stays as it is; words of the app are given as `say` and are said in the language of the paper. */
export type ReportCell = string | number | null | undefined | { say: string[] }
/** What a cell shows: a number stays a number */
export const cellOf = (v: ReportCell, say: (text: string) => string): string | number =>
  v && typeof v === 'object' ? v.say.map(say).join('\n') : (v ?? '')
/** A part of a report: a heading and a table. Its words are English and are said in the language of the paper. */
export type ReportPart = { title: string; heads: string[]; rows: ReportCell[][] }

const cell = (given: ReportCell, say: (text: string) => string) => {
  const v = cellOf(given, say)
  return typeof v === 'number'
    ? `<td style="text-align:end;white-space:nowrap">${esc(v.toLocaleString('en', { maximumFractionDigits: 6 }))}</td>`
    : `<td>${esc(v).replaceAll('\n', '<br>')}</td>`
}
const partHtml = (p: ReportPart, say: (text: string) => string) =>
  `<h2>${esc(say(p.title))}</h2><table style="margin-bottom:14px"><thead><tr>${p.heads.map(h => `<th>${esc(say(h))}</th>`).join('')}</tr></thead><tbody>${p.rows.map(r => `<tr>${r.map(v => cell(v, say)).join('')}</tr>`).join('')}</tbody></table>`

/** Prints a report on the paper of the organization in the language that is asked for, whatever the screen speaks. "Save as PDF" of the browser makes the PDF. */
export async function printReport(
  { title, parts, language }: { title: string; parts: ReportPart[]; language: 'ar' | 'en' },
  flash: (msg: string, ok?: boolean) => void,
) {
  // opened before anything is asked for: a browser only lets a click open a window
  const paper = window.open('', '_blank')
  if (!paper) return flash('Allow pop-ups for this site to print', false)
  const db = createClient()
  const [{ data, error }, printedBy, say] = await Promise.all([
    docSettingsGet(db, {}),
    currentUserName(db),
    speaker(language),
  ])
  if (error) {
    paper.close()
    return flash(errMsg(error), false)
  }
  const rtl = language === 'ar'
  const frame = frameFor((data as { settings?: DocSettings } | null)?.settings, { orient: 'landscape', rtl })
  const html = renderDocument(
    { ...frame, dir: rtl ? 'rtl' : 'ltr' },
    {
      ...{ title: say(title), bodyHtml: parts.map(p => partHtml(p, say)).join(''), lang: language, printedBy },
      labels: { page: say('Page'), of: say('of'), printed: say('Printed'), by: say('Printed by') },
    },
  )
  printHtml(html, paper)
}
