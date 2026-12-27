// Every text that a person can read is there in 12 languages: English in the code, the other 11 in src/infra/i18n/dict/.
// Usage: npm run i18n:check                          the texts of the source code
//        npm run i18n:check -- --database <name>     the messages of the functions of a rebuilt database (PGHOST, PGUSER, …)
// Exit code 1 when a translation is missing. New text: add it to each of the 11 files, or, when nobody ever reads it, to
// scripts/i18n/not-shown.json with the reason.
import { fileURLToPath } from 'node:url'
import { dbTexts } from './i18n/dbTexts.mjs'
import { notShown } from './i18n/notShown.mjs'
import { textsOf } from './i18n/texts.mjs'
import { LANGUAGES, dictionaryOf, halfTranslated, translator } from './i18n/words.mjs'

const at = process.argv.indexOf('--database')
const database = at > 0 ? process.argv[at + 1] : null
const problems = []
const report = (title, list) => {
  if (!list.length) return
  problems.push(...list)
  console.log(`\n${title}: ${list.length}`)
  for (const line of list.slice(0, 80)) console.log('  - ' + line)
  if (list.length > 80) console.log(`  … and ${list.length - 80} more`)
}

const listed = notShown(database ? 'not-shown-database.json' : 'not-shown.json')
const texts = (database ? dbTexts(database) : textsOf(fileURLToPath(new URL('../src', import.meta.url)))).filter(
  t => !listed.isNotShown(t),
)
const known = LANGUAGES.map(l => [l, translator(l)])
const gaps = texts.flatMap(({ text, at }) => {
  const missing = known.filter(([, has]) => !has(text)).map(([l]) => l)
  return missing.length
    ? [`"${text}" (${at[0]}) has no ${missing.length === LANGUAGES.length ? 'translation' : missing.join(', ')}`]
    : []
})
report('Texts without a translation', gaps)
const left = halfTranslated()
const halves = texts.flatMap(({ text, at }) => {
  const english = left(text)
  return english ? [`"${text}" (${at[0]}) keeps "${english}"`] : []
})
report('Texts of which only a part is translated', halves)
report('Entries of the not-shown list that nothing needs any more', listed.leftOver())

if (!database) {
  const dicts = LANGUAGES.map(l => [l, dictionaryOf(l)])
  const all = new Set(dicts.flatMap(([, words]) => Object.keys(words)))
  const signs = text => (text.match(/\{[a-n]\}/g) ?? []).sort().join()
  for (const [l, words] of dicts) {
    const own = Object.entries(words)
    report(
      `Missing in ${l}.json`,
      [...all].filter(en => !words[en]),
    )
    report(
      `Changing parts such as {a} lost in ${l}.json`,
      own.filter(([en, t]) => signs(en) !== signs(t)).map(([en]) => en),
    )
  }
  console.log(`\n${all.size} translations in each of ${LANGUAGES.length} languages.`)
}
console.log(
  `${texts.length} texts of the ${database ? 'database' : 'source code'} checked, ${gaps.length + halves.length} without a full translation.`,
)
process.exit(problems.length ? 1 : 0)
