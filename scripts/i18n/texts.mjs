// Reads every text that the program code can show on a screen: words between tags, labels, messages and templates.
// A changing part of a template becomes {a}, {b}, …, the way the translations write it.
import ts from 'typescript'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// attributes and properties that hold settings of the program, never words
const SETTING =
  /^(className|class|style|key|id|href|src|type|rel|target|method|as|d|viewBox|fill|stroke|color|background|border\w*|font\w*|padding|margin|display|position|width|height|gap|size|variant|path|icon|htmlFor|autoComplete|inputMode|accept|lang|dir|transform|transition|animation|gridTemplate\w*|gridColumn|flex\w*|align\w*|justify\w*|cursor|overflow\w*|boxShadow|letterSpacing|lineHeight|textAlign|textTransform|whiteSpace|zIndex|opacity|inset|top|left|right|bottom|minWidth|maxWidth|minHeight|maxHeight|table|column|col|event|channel|schema)$/
// functions whose text arguments are never shown
const INNER_CALL =
  /(^|\.)(from|rpc|select|eq|neq|in|is|or|order|channel|on|get|set|has|getItem|setItem|removeItem|querySelector\w*|addEventListener|removeEventListener|createElement\w*|fetch|router\.push|history\.push|params\.push|replace|replaceAll|split|join|includes|startsWith|endsWith|indexOf|lastIndexOf|test|match|matches|import|require|revalidatePath|redirect|log|warn|append|delete|getContext|setAttribute|getAttribute|toLocale\w*|padStart|padEnd|closest|matchMedia|like|ilike|not|filter|contains|overlaps|upsert|storage|getElementById|localeCompare|dispatchEvent|CustomEvent|Event|cookie|resolve|createHmac|createHash|update|digest|RegExp|URL|prefetch|execCommand|console\.error)$/
// what a server route tells the AI service, not the person
const FOR_THE_AI = /^(description|system|content|user|goal|\w*(System|Prompt|GUIDE)|SYS|GUIDE|BASE_KNOWLEDGE)$/
const ENTITIES = {
  amp: '&', nbsp: '\u00a0', lt: '<', gt: '>', apos: "'", '#39': "'", rsquo: "'", quot: '"', ldquo: '"', rdquo: '"',
  mdash: '—', ndash: '–', middot: '·', rarr: '→', larr: '←', hellip: '…', times: '×', copy: '©',
} // prettier-ignore
const HOLE = '\u0001'
const plain = s => s.replace(/&(#?\w+);/g, (all, name) => ENTITIES[name] ?? all)

function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const path = join(dir, e.name)
    if (e.isDirectory()) return filesUnder(path)
    return /\.tsx?$/.test(path) && !/database\.types|infra\/i18n\//.test(path) ? [path] : []
  })
}

/** Lines of words between two tags, joined the way React does it */
const jsxWords = text =>
  text
    .split('\n')
    .map((line, i, all) => (i ? line.trimStart() : line).replace(i < all.length - 1 ? /\s+$/ : /$^/, ''))
    .filter(Boolean)
    .join(' ')

/** plural(count, 'step') of shared/lib/format.ts */
const isPlural = e =>
  ts.isCallExpression(e) && e.expression.getText() === 'plural' && ts.isStringLiteralLike(e.arguments[1])

/** Every way a text expression can end: both sides of a choice, templates with holes for what changes */
function variants(e) {
  while (ts.isParenthesizedExpression(e)) e = e.expression
  if (ts.isStringLiteralLike(e)) return [e.text]
  if (isPlural(e))
    return ['', /[a-z]/.test(e.arguments[1].text) ? 's' : 'S'].map(s => `${HOLE} ${e.arguments[1].text}${s}`)
  if (ts.isConditionalExpression(e)) return [...variants(e.whenTrue), ...variants(e.whenFalse)].slice(0, 40)
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.PlusToken)
    return variants(e.left)
      .flatMap(a => variants(e.right).map(b => a + b))
      .slice(0, 200)
  if (!ts.isTemplateExpression(e)) return [HOLE]
  return e.templateSpans.reduce(
    (ways, span) => {
      const inside = variants(span.expression)
      return ways.flatMap(way => inside.map(x => way + x + span.literal.text)).slice(0, 200)
    },
    [e.head.text],
  )
}
/** true when a piece of a page stands inside: right={<Btn>EDIT</Btn>} holds words, right={8} a measure */
const holdsPage = n =>
  !!n && (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n) || !!ts.forEachChild(n, holdsPage))
const isSum = n => ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken
const holesNamed = text => {
  let i = 0
  return text.replace(/\u0001+/g, () => `{${'abcdefghijklm'[i++]}}`)
}

/** Calls found(text, node, kind) for every text of one file */
function readFile(source, found) {
  const onServer = source.fileName.includes('/app/api/')
  const inTemplate = n => {
    for (const way of variants(n))
      for (const part of way.split(/ [·|] /)) found(holesNamed(part.replace(/^\s*[·,]\s*/, '')), n, 'template')
  }
  const insideOf = n => {
    if (ts.isTemplateExpression(n)) n.templateSpans.forEach(s => insideOf(s.expression))
    else if (isSum(n)) [n.left, n.right].forEach(insideOf)
    else if (ts.isParenthesizedExpression(n)) insideOf(n.expression)
    else if (!ts.isStringLiteralLike(n)) visit(n)
  }
  const visit = n => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isTypeNode(n) || ts.isInterfaceDeclaration(n))
      return
    if (ts.isTypeAliasDeclaration(n)) return
    if (ts.isJsxText(n)) return found(plain(jsxWords(n.text)), n, 'tag')
    if (ts.isJsxAttribute(n) && (SETTING.test(n.name.getText()) || /^(name|role|data-.*)$/.test(n.name.getText())))
      return holdsPage(n.initializer) ? visit(n.initializer) : undefined
    if (ts.isPropertyAssignment(n)) {
      const name = n.name.getText().replace(/['"]/g, '')
      if (onServer && FOR_THE_AI.test(name)) return
      if (SETTING.test(name)) return holdsPage(n.initializer) ? visit(n.initializer) : undefined
      if (name === 'value' && n.parent.properties.some(p => p.name?.getText() === 'label')) return // the label is shown
      return visit(n.initializer)
    }
    if (onServer && ts.isVariableDeclaration(n) && FOR_THE_AI.test(n.name.getText())) return
    if (isPlural(n)) return inTemplate(n)
    // a lone "s" behind a word stays on the screen in every language
    if (ts.isJsxExpression(n) && n.expression && variants(n.expression).some(v => /^s$/i.test(v)))
      return found(`write plural() for the lone "s" of ${n.getText()}`, n, 'tag')
    if (ts.isCallExpression(n) && INNER_CALL.test(n.expression.getText())) {
      n.arguments.forEach(a => ts.isStringLiteralLike(a) || ts.isTemplateExpression(a) || visit(a))
      const from = n.expression.expression
      // ['OPEN', 'HELD'].includes(state) compares codes; [name, 'same customer'].filter(Boolean) is put together for the screen
      const compares = from && ts.isArrayLiteralExpression(from) && /\.(includes|indexOf)$/.test(n.expression.getText())
      return compares ? undefined : visit(n.expression)
    }
    if (ts.isBinaryExpression(n) && /^[=!]==?$/.test(n.operatorToken.getText()))
      return [n.left, n.right].forEach(x => ts.isStringLiteralLike(x) || visit(x))
    if (ts.isCaseClause(n)) return n.statements.forEach(visit)
    if (ts.isElementAccessExpression(n)) return visit(n.expression)
    if (ts.isStringLiteralLike(n)) return found(n.text, n, 'text')
    if (ts.isTemplateExpression(n) || (isSum(n) && variants(n).some(v => /[A-Za-z]/.test(v)))) {
      inTemplate(n)
      return insideOf(n)
    }
    ts.forEachChild(n, visit)
  }
  visit(source)
}

// what a text of the program looks like when it is not made of words
/** Codes of the modes of transport and of their groups (docs/adr/0135): the same in every language */
export const MODE_CODE = /^(O(FCL|LCL|CNS)|A(PAX|CAO)|[FD]EXP|I(FTL|LTL|GRP)|DOMT|(OF|AF|IR|DR)[RF]T)$/
const CODE = [
  /^(https?:|\/|\.|#|--|@|data:|&|\?)/,
  /^[A-Z]+_[A-Z_]+$/, // CODE_OF_A_STATE
  /^[A-Z]{2,3}$/, // units, currencies, countries
  MODE_CODE,
  /^[a-z_]+(\s*,\s*[a-z_*()]+)+$/, // columns
  /^[a-z]+[A-Z]\w*$/, // aName
  /^[A-Za-z]+(-[A-Za-z]+)+$/, // Content-Type, en-US
  /^M\d+[ .\d]/, // a drawing
  /(var\(|rgba?\(|rotate\(|translate\(|url\(|\dpx|\dfr|linear-gradient|sans-serif|position:|=>|;\s*$|solid |!inner|:\w+\(|\{\s*\w+:|sha\d+-)/,
  /<\/?[a-z]/, // a piece of a page
  /[\w-]=(\{a\}|"|\w)|\{a\}(?:[/_]|\?\w)|_\{[ab]\}/, // addresses and names with a changing part
  /^\[|\w+\[\w+/, // a selector
  /^[^ ]+@[^ ]+$|\.(xlsx|csv|png|js)$/,
  /^[a-z][\w./-]*(;\s?\w+[=-].*)?$/, // text/csv; charset=utf-8
]
/** true for words a person reads; false for codes, addresses, style rules and other parts of the program */
function isWords(text, kind) {
  const words = text.replace(/\{[a-m]\}/g, '').trim()
  if (!/[A-Za-z]{2}/.test(words) || /^\W*(\{\{[^}]*\}\}\W*)+$/.test(text)) return false
  if (kind === 'tag') return true
  // one small word is a part of the program, unless a name stands before it: "SO-12 saved"
  const small = /^[a-z0-9_.:/#*,-]+$/.test(words) && !/^\{a\} [a-z]{3,}$/.test(text)
  return !small && !CODE.some(rule => rule.test(text))
}

/** Every text of the code under `dir`: { text, kind, at: ['features/x/File.tsx:12', …] } */
export function textsOf(dir) {
  const texts = new Map()
  for (const file of filesUnder(dir)) {
    const kindOfFile = file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, kindOfFile)
    readFile(source, (raw, node, kind) => {
      const text = raw.replace(/\s+/g, ' ').trim()
      if (!isWords(text, kind)) return
      const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1
      const at = `${file.slice(dir.length + 1)}:${line}`
      if (texts.has(text)) texts.get(text).at.push(at)
      else texts.set(text, { text, kind, at: [at] })
    })
  }
  return [...texts.values()]
}
