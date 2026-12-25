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
