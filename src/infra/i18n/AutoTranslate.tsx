'use client'
import { useEffect, useRef } from 'react'
import { usePathname } from '@/shared/lib/nav'
import { turnArrows } from './arrows'
import { RTL, type Locale } from './messages'
import { loadBuiltinDict } from './dict'
import { addHeldNames, signedInKey } from './heldNames'
import { buildDict, setLanguage, translateShown } from './lookup'
import { partyAreasReader, withAreas } from './partnerAreas'
import { screenTexts } from './screen'
import { forgetShown, shownAsker } from './shown'

/*
 * Translates every screen's interface text in the browser, from the built-in dictionary of the viewer's language (dict/<lang>.json)
 * plus translations held in the database.
 * English is the base: text with no translation stays English. Data (names, codes, numbers) is left alone
 * because only exact dictionary matches change. Texts people typed come from the database in the viewer's language (shown.ts),
 * also on an English screen. Mark an element translate="no" to keep it untouched, but for the sign behind the name of an external
 * organization, such as (MNL): it is added on every screen (partnerAreas.ts).
 */

/** The browser's own yes/no window stands outside the page: its question is translated on the way in. Returns the undo. */
function translateQuestions(show: (text: string) => string) {
  const native = window.confirm
  window.confirm = question => native.call(window, (question ?? '').split('\n').map(show).join('\n'))
  return () => void (window.confirm = native)
}

export default function AutoTranslate({ locale }: { locale: Locale }) {
  const path = usePathname()
  const areas = useRef<ReturnType<typeof partyAreasReader> | null>(null)
  useEffect(() => areas.current?.pageOpened(), [path])
  useEffect(() => {
    if (typeof document === 'undefined') return
    let alive = true
    let undo = () => {}
    forgetShown()
    const builtinDict = locale === 'en' ? Promise.resolve({}) : loadBuiltinDict(locale)
    builtinDict
      .then(builtin => {
        if (!alive) return
        setLanguage(locale)
        const words = buildDict(locale, builtin)
        const inWords = (text: string) => translateShown(words, text, t => asker.ask(t))
        const inTurn = RTL.includes(locale) ? (text: string) => turnArrows(text, inWords(text)) : inWords
        const show = (text: string) => withAreas(inTurn(text))
        const screen = screenTexts(show, withAreas)
        const refresh = () => {
          if (alive) screen.refresh()
        }
        const asker = shownAsker(locale, signedInKey, refresh)
        const names = (areas.current = partyAreasReader(signedInKey, refresh))
        let questionsBack = () => {}
        undo = () => {
          asker.stop()
          names.stop()
          questionsBack()
          screen.stop()
        }
        screen.start()
        questionsBack = translateQuestions(show)
        if (locale !== 'en') return addHeldNames(locale, words, refresh, () => alive)
      })
      .catch(() => {})

    return () => {
      alive = false
      undo()
      setLanguage('en')
    }
  }, [locale])
  return null
}
