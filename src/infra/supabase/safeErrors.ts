// Screens and API answers show the message of a database error. Messages that our own functions raise are written for people
// and pass unchanged. The ones PostgreSQL, the data API and the file storage write themselves name tables, columns, rules and values:
// here, before any screen or route sees them, they are replaced. The code stays, so `error.code === '23505'` still works.

const AGAIN = 'Something went wrong. Please try again.'
/** Texts by error code: all of them are in the 12 app languages. */
const TEXT: Record<string, string> = {
  '23505': 'This already exists.',
  '23503': 'It is still in use, or something it needs is missing.',
  '23502': 'A value is missing.',
  '23514': 'A value is not valid.',
  '42501': 'You do not have permission to do this.',
  '57014': 'This took too long. Please try again.',
  PGRST003: 'This took too long. Please try again.',
}

/** Rules that a person can do something about, by the message of the database. */
const KNOWN: [RegExp, string][] = [
  [
    /^insert or update .*_lot_no_fkey"/,
    'This lot does not exist for this goods/service. Make it on the CUSTODY page first, or leave LOT empty.',
  ],
  [
    /^insert or update .*_item(_code_fkey|_fk)"/,
    'This goods/service code is not on the GOODS & SERVICES page. Add it there first, or leave the code empty.',
  ],
  [/^insert or update .*_hs_code_fkey"/, 'This HS code is not in the list of HS codes. Choose one of the list.'],
  [
    /^insert or update .*_origin_country_fkey"/,
    'This country of origin is not in the list of countries. Use its code of two letters, such as EG.',
  ],
]

const known = (message: string) => KNOWN.find(([rule]) => rule.test(message))?.[1]

const byCode = (code = '') => TEXT[code] || (code.startsWith('22') ? TEXT['23514'] : AGAIN)

/** Codes that our database functions use for messages of their own. With any other code the message is never theirs. */
const OWN_CODES = new Set('BKORD P0001 P0002 22004 22012 22023 22P02 23502 23503 23505 23514 23P01 42501'.split(' '))
/** How PostgreSQL, PostgREST and the storage service word their messages. */
const TECHNICAL = [
  /violates .*(constraint|policy)/i,
  /permission denied (for|to) /i,
  /must be owner of|no privileges/i,
  /\b(relation|column|function|table|type|schema|operator|role|record|trigger|constraint) .*(does not exist|has no field|is not unique)/i,
  /invalid input (syntax|value)|malformed|syntax error/i,
  /invalid (value|name|byte sequence|parameter value) for|cannot (cast|extract|call|get|subscript|deconstruct) /i,
  /too long for type|out of range|field overflow|^division by zero|null value (in|not allowed)/i,
  /query returned (no|more than one) row|JSON object requested|schema cache/i,
  /canceling statement|deadlock|could not (serialize|obtain)|connection (refused|terminated|to server)/i,
]

/** The text to show for a database or storage error, or null when its own message is meant for people. */
export function safeMessage(code: string | undefined, message: string): string | null {
  const own = (!code || OWN_CODES.has(code)) && message && !TECHNICAL.some(t => t.test(message))
  if (own) return null
  if (!code && /policy|permission/i.test(message)) return TEXT['42501']
  return known(message) || byCode(code)
}

type ErrorBody = { code?: string; message?: string; error?: string; details?: unknown; hint?: unknown }

/** For the server log: what happened, without the values that a message about wrong input repeats. */
function logServerSide(url: string, code: string | undefined, message: string) {
  if (typeof window !== 'undefined') return
  console.error(
    'database error',
    code || '-',
    new URL(url).pathname,
    code?.startsWith('22') ? '' : message.slice(0, 300),
  )
}

async function safeAnswer(url: string, res: Response): Promise<Response> {
  const text = await res.text()
  const again = (body: string) =>
    new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers })
  let body: ErrorBody
  try {
    body = JSON.parse(text)
  } catch {
    // not from the database: a proxy's HTML page, for example
    return again(JSON.stringify({ message: AGAIN }))
  }
  if (typeof body?.message !== 'string') return again(text)
  // the storage service puts its own words ("Duplicate") where the database has a code
  const code = typeof body.code === 'string' && /^[0-9A-Z]{5,8}$/.test(body.code) ? body.code : undefined
  const safe = safeMessage(code, body.message)
  if (safe === null) return again(text)
  logServerSide(url, code, body.message)
  return again(JSON.stringify({ ...body, message: safe, details: null, hint: null }))
}

const addressOf = (input: Parameters<typeof fetch>[0]) =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input.url

/** `safeFetch` that tells the database which language the person types in, so a text goes into the column of its language. */
export function typingFetch(language: () => string | null): typeof fetch {
  return (input, init) => {
    const lang = /^(POST|PATCH|PUT)$/i.test(init?.method || '') && /\/rest\/v1\//.test(addressOf(input)) && language()
    if (!lang) return safeFetch(input, init)
    const headers = new Headers(init?.headers)
    headers.set('x-byk-lang', lang)
    return safeFetch(input, { ...init, headers })
  }
}

/** `fetch` for a Supabase client: answers of the data API and the file storage carry only messages that people may read. */
export const safeFetch: typeof fetch = async (input, init) => {
  const url = addressOf(input)
  const res = await fetch(input, init)
  if (res.ok || res.status === 304 || !res.body || !/\/(rest|storage)\/v1\//.test(url)) return res
  return safeAnswer(url, res)
}
