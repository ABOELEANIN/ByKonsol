// Makes two documents of docs/engineering from the source and the test results, so that they cannot become out of date:
//   API_CATALOGUE.md           every server route, from src/app/api and the answers in the test of the refusals
//   ROLE_PERMISSION_MATRIX.md  who may do what, from the lists of the test of the rights (npm run test:roles)
// Usage: npm run docs:reference [-- --check]. --check fails when a document is older than its source.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import prettier from 'prettier'
import ts from 'typescript'

const read = file => readFileSync(file, 'utf8')
const cell = s => String(s).replaceAll('|', '\\|').replaceAll('<', '&lt;').replaceAll('\n', ' ')
const row = cells => `| ${cells.map(cell).join(' | ')} |`
const table = (head, rows) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n')

// ── Server routes ────────────────────────────────────────────────────

const API = 'src/app/api'
const ANSWERS = 'tests/unit/__snapshots__/routeRefusals.test.ts.snap'

/** Who may call a route, by what its code asks for. The first one that fits counts. */
const CALLERS = [
  [/Authorization: Bearer <key>/, 'The ERP of an organization, with the key of its connection'],
  [/headers\.get\('x-(email|flow)-secret'\)/, 'The database, with the shared worker secret'],
  [/x-hub-signature-256/, 'Meta, every call signed with the app secret'],
  [/cronHeader === secret/, 'The database with its secret, or Portal Admins'],
  [/!me\.isSuperAdmin/, 'Portal Super Admin'],
  [/!me\.isPlatformAdmin|admin !== true/, 'Portal Super Admin and Portal Admins'],
  [/canBulkOrders/, 'Logistics Manager'],
  [/mayCreateShipments/, 'Purchasing, Sales and Logistics Managers'],
  [/getMe\(\)|auth\.getUser\(\)/, 'Signed-in people; the database decides what they may see and change'],
]
/** Work that several routes hand on to one file: who may call and what is accepted is written there. */
const SHARED = [
  [/=> mailSignInReturned\(/, 'src/features/messaging/lib/signInReturn.ts'],
  [/\.\.\.FILE_PART/, 'src/infra/http/aiFile.ts'],
]
/** Said by hand: the routes with a finer rule, and those open to everybody on purpose, with the reason. */
const SAID = {
  '/api/admin/logins':
    'Portal Super Admin and Portal Admins; Logistics Managers and the administrators of external organizations for Internal Users of their own organization',
  '/api/admin/logins/reset':
    'Portal Super Admin and Portal Admins for Logistics Managers; Logistics Managers for Internal Users of their organization',
  '/api/account/forgot': 'Everybody; always the same answer, limited per address',
  '/api/account/signup': 'Everybody; always the same answer, limited per address',
  '/api/assistant': 'Everybody, on the website; limited',
  '/api/demo': 'Everybody; opens only the demo organizations of the sign-in page, limited per address',
  '/api/flow/trigger/[token]': 'Whoever has the secret link of the workflow',
  '/api/site-icon': 'Everybody; a picture',
  '/api/wecom/callback': 'WeCom only; each call is signed and sealed with our keys',
}

const answers = Object.fromEntries(
  [...read(ANSWERS).matchAll(/not signed in > (\S+)\/route\.ts 1`\] = `\n\[\n([\s\S]*?)\]/g)].map(m => [
    `/api/${m[1]}`,
    [...m[2].matchAll(/"([^"]+)"/g)].map(a => a[1]),
  ]),
)

const find = (node, test, out = []) => {
  if (test(node)) out.push(node)
  ts.forEachChild(node, child => void find(child, test, out))
  return out
}
const calls = name => n => ts.isCallExpression(n) && n.expression.getText() === name

/** The names a route accepts: the object given to readBody or readQuery, written there or as a constant of the file. */
const inputs = (source, reader) =>
  find(source, calls(reader)).flatMap(call => {
    const names = spec => {
      if (ts.isIdentifier(spec))
        spec = find(source, n => ts.isVariableDeclaration(n) && n.name.getText() === spec.text)[0]?.initializer
      if (!spec || !ts.isObjectLiteralExpression(spec))
        throw new Error(`${source.fileName}: fields of ${reader} not found`)
      // ...FILE_PART: the fields of a constant that several routes share
      return spec.properties.flatMap(p => (ts.isSpreadAssignment(p) ? names(p.expression) : [p.name.text]))
    }
    return names(call.arguments[1])
  })

const about = text => {
  const comments = [...text.matchAll(/\/\*\*([\s\S]*?)\*\/\n(?=export |const |type )/g)].map(m => m[1])
  const comment = comments.find(c => c.length > 40) ?? comments[0] ?? ''
  const lines = comment.split('\n').map(l => l.replace(/^\s*\*? ?/, '').trim())
  return lines
    .join(' ')
    .trim()
    .split(/(?<=\.)\s/)[0]
}

const route = file => {
  const address = `/api/${file.replaceAll('\\', '/').replace(/\/route\.ts$/, '')}`
  const text = read(join(API, file))
  const all = [text, ...SHARED.filter(([handsOn]) => handsOn.test(text)).map(([, shared]) => read(shared))].join('\n')
  const source = ts.createSourceFile(file, all, ts.ScriptTarget.Latest, true)
  const who = SAID[address] ?? CALLERS.find(([asks]) => asks.test(all))?.[1]
  if (!who) throw new Error(`${address} asks nobody who they are. Meant so? Write it in SAID with the reason.`)
  const answer = answers[address]
  if (!answer) throw new Error(`${address} has no answer in ${ANSWERS}. Run npm test first.`)
  const body = inputs(source, 'readBody')
  const query = inputs(source, 'readQuery').map(name => `?${name}`)
  return [
    address,
    answer.map(a => a.split(' ')[0]).join(', '),
    who,
    [...new Set([...query, ...body])].join(', '),
    answer,
    about(text),
  ]
}

const routes = readdirSync(API, { recursive: true, encoding: 'utf8' })
  .filter(f => f.endsWith('route.ts'))
  .sort()
  .map(route)

const catalogue = `<!-- Made by \`npm run docs:reference\` from src/app/api. Do not edit by hand. -->

# Server routes

${routes.length} addresses. Everything else the screens read or change goes straight to the database, under the rights of the
signed-in person ([ROLE_PERMISSION_MATRIX.md](ROLE_PERMISSION_MATRIX.md)).

- What a route accepts is named in its code and read as a known kind ([ADR 0012](../adr/0012-route-input.md)). Anything else is not used.
- A route that says no answers \`{ "ok": false, "error": "the reason" }\` with a status from 400 up ([ADR 0014](../adr/0014-one-refusal.md)).
- "Visitor gets" is the answer to somebody who is not signed in and sends nothing. The unit tests call every route that way,
  with a database that knows nobody.

${table(
  ['Address', 'Who may call it', 'Accepts', 'Visitor gets', 'What it does'],
  routes.map(([address, , who, accepts, answer, what]) => [address, who, accepts, answer.join(', '), what]),
)}
`

// ── Rights ───────────────────────────────────────────────────────────

const PEOPLE = [
  ['S', 'Portal Super Admin'],
  ['L', 'Logistics Manager'],
  ['D', 'Department Manager'],
  ['I', 'Internal User'],
  ['X', 'External organization'],
  ['O', 'Switched off'],
  ['U', 'Without a department'],
]
const names = PEOPLE.map(([, name]) => name)

const duties = [
  ...read('tests/db/roles/duties.sql').matchAll(/^\s*\('((?:[^']|'')+)', '((?:[^']|'')+)', '([yn]{7})'/gm),
].map(m => ({ area: m[1], what: m[2].replaceAll("''", "'"), may: [...m[3]].map(c => (c === 'y' ? 'yes' : '')) }))
const areas = [...new Set(duties.map(d => d.area))]

const rights = read('tests/db/roles/rights.txt')
  .split('\n')
  .filter(l => l && !l.startsWith('#'))
  .map(l => l.split('|').map(s => s.trim()))
const ACTIONS = ['read', 'add', 'change', 'delete']
const tables = [...new Set(rights.filter(r => ACTIONS.includes(r[0])).map(r => r[1]))].sort()
const letters = (action, name) => rights.find(r => r[0] === action && r[1] === name)?.[2] ?? ''
const functions = rights.filter(r => r[0] === 'run')

const matrix = `<!-- Made by \`npm run docs:reference\` from tests/db/roles. Do not edit by hand. -->

# Who may do what

Measured, not only intended: \`npm run test:roles\` signs in as each of the seven kinds of people and tries every line below in a
database made from the migrations, with invented organizations. The check of a pull request fails when an answer changes.
The people of another organization are tried by \`npm run test:tenant\`: they reach nothing.

## Work

${duties.length} things people do, tried on the records of one organization. Department Manager and Internal User work in Purchasing there.

${areas
  .map(
    a =>
      `### ${a[0].toUpperCase()}${a.slice(1)}\n\n${table(
        ['', ...names],
        duties.filter(d => d.area === a).map(d => [d.what, ...d.may]),
      )}`,
  )
  .join('\n\n')}

## Tables

Who reaches rows of the organization in each table, straight, without a function: ${PEOPLE.map(([l, n]) => `**${l}** ${n}`).join(', ')}.
Empty: nobody.

${table(
  ['Table', ...ACTIONS],
  tables.map(t => [t, ...ACTIONS.map(a => letters(a, t))]),
)}

## Database functions that change records

${functions.length} functions changed a record of the organization for these people.

${table(
  ['Function', 'For'],
  functions.map(r => [r[1], r[2]]),
)}
`

// ── Write or check ───────────────────────────────────────────────────

const check = process.argv.includes('--check')
for (const [name, text] of [
  ['API_CATALOGUE.md', catalogue],
  ['ROLE_PERMISSION_MATRIX.md', matrix],
]) {
  const file = `docs/engineering/${name}`
  const made = await prettier.format(text, { ...(await prettier.resolveConfig(file)), parser: 'markdown' })
  if (!check) writeFileSync(file, made)
  else if (made !== read(file)) {
    console.error(`${file} is older than its source. Run npm run docs:reference.`)
    process.exitCode = 1
  }
}
console.log(
  `${routes.length} server routes, ${duties.length} kinds of work, ${tables.length} tables, ${functions.length} functions.`,
)
