// A stand-in for the Supabase client in the tests of the server routes. It answers with what a test gives it and remembers
// every question, so a test can say what may and what may not have been written.

/** One question to the database: a table or function, what was done, with which values, and the filters behind it. */
export type Call = { on: string; verb: string; value: unknown; filters: unknown[][] }
type Failure = { error: { message: string; code?: string } }
type Answer = unknown | ((call: Call) => unknown)

const isFailure = (x: unknown): x is Failure =>
  !!x && typeof x === 'object' && 'error' in x && typeof x.error !== 'string' // a text is the answer of a function
const WRITES = ['insert', 'update', 'upsert', 'delete']

/**
 * answers: 'users' (reading), 'users.update' (writing), 'rpc.fn_x' (a function), 'storage.download', 'auth.createUser'.
 * A value or a function of the question; { error } is refused by the database. Without an answer: nothing found.
 */
export function fakeDb(given: Record<string, Answer> = {}, user: { id: string; email?: string } | null = null) {
  // the AI may cost something, unless a test says otherwise
  const answers: Record<string, Answer> = { 'rpc.fn_ai_start': { id: 'usage' }, ...given }
  const calls: Call[] = []
  const reply = (call: Call, one: boolean) => {
    const name = call.verb === 'select' || call.on.startsWith('rpc.') ? call.on : `${call.on}.${call.verb}`
    const found = name in answers ? answers[name] : null
    const got = typeof found === 'function' ? found(call) : found
    if (isFailure(got)) return { data: null, error: got.error, count: null }
    const data = one ? ((Array.isArray(got) ? got[0] : got) ?? null) : (got ?? null)
    return { data, error: null, count: Array.isArray(got) ? got.length : null }
  }
  const question = (on: string, value?: unknown) => {
    const call: Call = { on, verb: on.startsWith('rpc.') ? 'call' : 'select', value, filters: [] }
    calls.push(call)
    let one = false
    const query: Record<string, unknown> = new Proxy(
      {},
      {
        get: (_, name: string) => {
          if (name === 'then') {
            const done = Promise.resolve(reply(call, one))
            return done.then.bind(done)
          }
          return (...args: unknown[]) => {
            if (WRITES.includes(name)) Object.assign(call, { verb: name, value: args[0] })
            else if (name === 'single' || name === 'maybeSingle') one = true
            else if (name !== 'select') call.filters.push([name, ...args])
            return query
          }
        },
      },
    )
    return query
  }
  const ask =
    (area: string, verb: string) =>
    async (...value: unknown[]) => {
      const call: Call = { on: area, verb, value, filters: [] }
      calls.push(call)
      return reply(call, true)
    }
  const area = (name: string) => new Proxy({}, { get: (_, verb: string) => ask(name, verb) })
  const db = {
    from: (table: string) => question(table),
    rpc: (name: string, args?: unknown) => question(`rpc.${name}`, args),
    schema: (schema: string) => ({
      from: (table: string) => question(`${schema}.${table}`),
      rpc: (name: string, args?: unknown) => question(`rpc.${schema}.${name}`, args),
    }),
    storage: { from: () => area('storage') },
    auth: { getUser: async () => ({ data: { user }, error: null }), admin: area('auth') },
  }
  return {
    db,
    calls,
    /** The answers from here on: a test may change them. */
    answers,
    /** What was written, in order: 'users.update', 'auth.createUser' ... */
    writes: () => calls.filter(c => c.verb !== 'select' && c.verb !== 'call').map(c => `${c.on}.${c.verb}`),
    /** The values of the last question of this name. */
    last: (on: string, verb: string) => calls.filter(c => c.on === on && c.verb === verb).at(-1)?.value,
  }
}

/** A request with a JSON body, as a screen sends it. */
export const sent = (body: unknown, method = 'POST', url = 'https://example.com/api') =>
  new Request(url, { method, body: JSON.stringify(body) })

/** Status and answer of a route together. */
export const answer = async (res: Response) => ({ status: res.status, ...(await res.json()) })
