import { createClient } from '@/infra/supabase/client'
import { signedInKey } from '@/infra/i18n/heldNames'
import { typedIn } from '@/infra/i18n/shown'
import { speaker } from '@/infra/i18n/speaker'
import { errMsg } from '@/shared/ui/kit'
import { docSettingsGet } from '../data/documents'
import { currentUserName, esc, frameFor, printHtml, renderDocument, type DocSettings } from './doc-letterhead'

/** A name or a note from the database (goods, ports) is shown in the language of the paper where it is known; words of the app are given as `say`. */
export type ReportCell = string | number | null | undefined | { say: string[] }
/** How a report speaks: the words of the app, and the texts that come from the database */
type Voice = { say: (text: string) => string; typed: (text: string) => string }
/** What a cell shows: a number stays a number */
export const cellOf = (v: ReportCell, { say, typed }: Voice): string | number =>
  v && typeof v === 'object' ? v.say.map(say).join('\n') : typeof v === 'string' ? typed(v) : (v ?? '')
/** A part of a report: a heading and a table. Its words are English and are said in the language of the paper. */
export type ReportPart = { title: string; heads: string[]; rows: ReportCell[][] }

/** Asks for everything that the report has to say in that language */
export async function voiceOf(parts: ReportPart[], language: string): Promise<Voice> {
  const texts = parts.flatMap(p => p.rows.flat()).filter(v => typeof v === 'string')
  const [say, typed] = await Promise.all([speaker(language), typedIn(language, texts, signedInKey)])
  return { say, typed }
}

const cell = (given: ReportCell, voice: Voice) => {
  const v = cellOf(given, voice)
  return typeof v === 'number'
    ? `<td style="text-align:end;white-space:nowrap">${esc(v.toLocaleString('en', { maximumFractionDigits: 6 }))}</td>`
    : `<td>${esc(v).replaceAll('\n', '<br>')}</td>`
}
const partHtml = (p: ReportPart, voice: Voice) =>
  `<h2>${esc(voice.say(p.title))}</h2><table style="margin-bottom:14px"><thead><tr>${p.heads.map(h => `<th>${esc(voice.say(h))}</th>`).join('')}</tr></thead><tbody>${p.rows.map(r => `<tr>${r.map(v => cell(v, voice)).join('')}</tr>`).join('')}</tbody></table>`

/** Prints a report on the paper of the organization in the language that is asked for, whatever the screen speaks. "Save as PDF" of the browser makes the PDF. */
export async function printReport(
  { title, parts, language }: { title: string; parts: ReportPart[]; language: 'ar' | 'en' },
  flash: (msg: string, ok?: boolean) => void,
) {
  // opened before anything is asked for: a browser only lets a click open a window
  const paper = window.open('', '_blank')
  if (!paper) return flash('Allow pop-ups for this site to print', false)
  const db = createClient()
  const [{ data, error }, printedBy, voice] = await Promise.all([
    docSettingsGet(db, {}),
    currentUserName(db),
    voiceOf(parts, language),
  ])
  if (error) {
    paper.close()
    return flash(errMsg(error), false)
  }
  const { say } = voice
  const rtl = language === 'ar'
  const frame = frameFor((data as { settings?: DocSettings } | null)?.settings, { orient: 'landscape', rtl })
  const html = renderDocument(
    { ...frame, dir: rtl ? 'rtl' : 'ltr' },
    {
      ...{ title: say(title), bodyHtml: parts.map(p => partHtml(p, voice)).join(''), lang: language, printedBy },
      labels: { page: say('Page'), of: say('of'), printed: say('Printed'), by: say('Printed by') },
    },
  )
  printHtml(html, paper)
}
