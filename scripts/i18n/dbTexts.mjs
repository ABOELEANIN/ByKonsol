// Reads the messages that the functions of the database can show on a screen (refusals, answers and notes), from a rebuilt
// database. A changing part (%, %s) becomes {a}, {b}, …, the way the translations write it.
import { execFileSync } from 'node:child_process'

const FUNCTIONS = `select json_agg(json_build_object('fn', n.nspname || '.' || p.proname, 'body', p.prosrc))
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'core', 'cst', 'md', 'goods_services', 'intel', 'audit') and p.prokind = 'f'`

const TEXT = "'((?:[^']|'')+)'"
const PLACES = [
  { re: new RegExp(`raise\\s+(?:exception\\s+)?(?:using\\s+message\\s*=\\s*)?${TEXT}`, 'gi') },
  {
    re: new RegExp(
      `'(?:error|message|reason|note|warning|hint|problem|text|summary|title|label)'\\s*,\\s*(?:format\\s*\\(\\s*)?${TEXT}`,
      'gi',
    ),
  },
  { re: new RegExp(`format\\s*\\(\\s*${TEXT}`, 'gi') },
]
const holesNamed = text => {
  let i = 0
  return text
    .replace(/%%/g, '\u0002')
    .replace(/%(?:\d+\$)?[sIL]?/g, () => `{${'abcdefghijklm'[i++]}}`)
    .replace(/\u0002/g, '%')
}
const SQL =
  /->>|\bcoalesce\(|\bexcluded\.|^\{a\} = null$|^r\.\w+ = |^(case when |case upper\(btrim|truncate |comment on )/
const isWords = t =>
  /[A-Za-z]{3}/.test(t.replace(/\{[a-m]\}/g, '')) &&
  /\s/.test(t.trim()) &&
  !SQL.test(t) &&
  !/^\s*(select|insert|update|delete|create|alter|drop|grant|revoke|with|refresh|and|where|or|set|from|order by)\b/i.test(
    t,
  ) &&
  !/[<>{]\w*"|::|https?:|=\{|\{a\}\.\{b\}/.test(t)

/** Where the value that starts at `i` ends: a text, a name, a call or a case … end, with its casts and keys */
function endOfValue(body, i) {
  let depth = 0
  const step =
    /'(?:[^']|'')*'|\bcase\b|\bend\b|[()]|\|\||[,;]|\b(?:then|else|when|loop|from|where|into|using|as|and|or)\b/gi
  step.lastIndex = i
  for (let m = step.exec(body); m; m = step.exec(body)) {
    if (m[0][0] === "'") continue
    const opens = m[0] === '(' || /^case$/i.test(m[0])
    const closes = m[0] === ')' || /^end$/i.test(m[0])
    if (opens) depth++
    else if (depth === 0) return m.index
    else if (closes) depth--
  }
  return body.length
}
/** Texts put together with ||: 'Email to ' || address, one for each line */
function joinedTexts(body) {
  const out = []
  let done = 0
  for (const { index } of body.matchAll(/'(?:[^']|'')*'/g)) {
    if (index < done) continue
    const before = body.slice(0, index)
    const parts = [/\|\|\s*E?$/i.test(before) ? null : '']
    let at = index
    for (;;) {
      const end = endOfValue(body, at)
      const value = body.slice(at, end).trim()
      const text = /^E?'((?:[^']|'')*)'$/i.exec(value)
      parts.push(text ? text[1].replace(/''/g, "'") : /^chr\(10\)$/i.test(value) ? '\\n' : null)
      if (text) done = end
      if (body.slice(end, end + 2) !== '||') break
      at = end + 2
    }
    if (parts.length < 3 && parts[0] !== null) continue
    const isFormat = /format\s*\(\s*E?$/i.test(before)
    const whole = parts.map(p => p ?? (isFormat ? '' : '\u0003')).join('')
    for (const line of whole.split('\\n')) {
      let i = 0
      out.push(isFormat ? holesNamed(line) : line.replace(/\u0003/g, () => `{${'abcdefghijklm'[i++]}}`))
    }
  }
  return out
}

export function dbTexts(database) {
  const out = execFileSync('psql', ['-X', '-At', '-d', database, '-c', FUNCTIONS], { maxBuffer: 1 << 28 }).toString()
  const texts = new Map()
  const add = (fn, raw) => {
    const text = raw.replace(/\s+/g, ' ').trim()
    if (!isWords(text)) return
    if (texts.has(text)) texts.get(text).at.push(fn)
    else texts.set(text, { text, at: [fn] })
  }
  for (const { fn, body: source } of JSON.parse(out)) {
    const body = source.replace(/--[^\n']*$/gm, '')
    for (const { re } of PLACES) for (const [, raw] of body.matchAll(re)) add(fn, holesNamed(raw.replace(/''/g, "'")))
    for (const text of joinedTexts(body)) add(fn, text)
  }
  return [...texts.values()]
}
