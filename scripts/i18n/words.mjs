// The translations of the repository, looked up by the program's own rules (src/infra/i18n/lookup.ts).
import ts from 'typescript'
import { existsSync, readFileSync } from 'node:fs'

const I18N = new URL('../../src/infra/i18n/', import.meta.url)

/** One TypeScript file of the app as a module, with the modules it needs given by name */
function load(name, needs = {}) {
  const code = ts.transpileModule(readFileSync(new URL(name, I18N), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const made = { exports: {} }
  new Function('exports', 'module', 'require', code)(made.exports, made, x => needs[x])
  return made.exports
}

const messages = load('messages.ts')
// Each translation carries a mark, so a word that is the same in two languages ("Portal") counts as translated when it
// stands in the dictionary.
const MARK = '\u2060'
const marked = words => Object.fromEntries(Object.entries(words).map(([en, text]) => [en, text && text + MARK]))
const MESSAGES = Object.fromEntries(Object.entries(messages.MESSAGES).map(([l, words]) => [l, marked(words)]))
const lookup = load('lookup.ts', { './messages': { ...messages, MESSAGES }, './shown': { shownOf: () => undefined } })
/** The 11 languages that need a translation; English is the text itself */
export const LANGUAGES = messages.LOCALES.filter(l => l !== 'en')

export function dictionaryOf(language) {
  const file = new URL(`dict/${language}.json`, I18N)
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
}

/** Answers for a language: is this text translated? */
export function translator(language, words = dictionaryOf(language)) {
  const dict = lookup.buildDict(language, marked(words))
  const known = sample => !/[A-Za-z]{2}/.test(sample) || lookup.translateText(dict, sample).includes(MARK)
  return text => {
    lookup.setLanguage(language)
    // a part that stands right against a word can be empty: "MISTAKE{b}" is "MISTAKE" or "MISTAKES"
    const bare = text.replace(/(?<=\p{L}|\))\{[a-m]\}|^\{[a-m]\}(?=\p{L})/gu, '')
    return [text, bare].some(t => known(t) || known(t.replace(/(?<!\{)\{[a-z]+\}(?!\})/g, '7')))
  }
}

/**
 * Answers for a text: the English words that stay between the translated ones, such as "to the cost" when only "Added {a}" is
 * translated; null when nothing stays. Arabic shows it, as it shares no letters with English, and all languages have the same texts.
 */
export function halfTranslated(words = dictionaryOf('ar')) {
  const dict = lookup.buildDict('ar', words)
  const onPurpose = Object.values(words).join('\n') // names and commands that the translations keep in English
  return text => {
    lookup.setLanguage('ar')
    const shown = lookup.translateText(dict, text.replace(/\{[a-z]+\}/g, '7'))
    if (!/\p{Script=Arabic}/u.test(shown)) return null // nothing translated: translator() reports it
    const runs =
      shown
        .replace(/\{\{.*?\}\}|\S+@\S+|MyLogistics|ByKONSOL/g, ' 7 ')
        .match(/(?<!\w)[A-Za-z][A-Za-z'’-]*(?:,? [A-Za-z][A-Za-z'’-]*)+/g) ?? []
    return runs.find(run => !onPurpose.toLowerCase().includes(run.toLowerCase())) ?? null
  }
}
