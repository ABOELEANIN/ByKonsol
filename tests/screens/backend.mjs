// The back end of the screen tests: the rebuilt database with invented people and orders, the same data API as Supabase
// (PostgREST), and a stand-in for the sign-in service. This machine only; it accepts one test password for everybody.
import { execFile, execFileSync, spawn } from 'node:child_process'
import { createHash, createHmac, randomUUID } from 'node:crypto'
import { createServer, request } from 'node:http'

const PORT = 54321
const API = 54322
const SECRET = 'only-for-the-screen-tests-on-this-machine'
const DB = 'bykonsol_test_screens'
const host = process.env.PGHOST || 'localhost'
if (!/^(localhost|127\.0\.0\.1|\/.*)$/.test(host)) throw new Error(`Refusing: PGHOST is ${host}, not this machine`)

const psql = (db, ...args) =>
  execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', db, ...args], { encoding: 'utf8' })
psql('postgres', '-c', `drop database if exists ${DB}`, '-c', `create database ${DB} template bykonsol_test`)
for (const f of ['01_world', '02_orders', '03_shipments', '04_customs_mail'])
  psql(DB, '-o', '/dev/null', '-f', `tests/db/process/${f}.sql`)
// the zone of the organization's country, as in the real list of countries: today in a record is today there (ADR 0091)
psql(DB, '-c', "update md.cnt set time_zone = 'Africa/Cairo' where cnt_code = 'EG'")
// the compliance tests and their worker, which a test system calls every 30 seconds (tests/db/compliance)
const kit = execFileSync('node', ['scripts/compliance.mjs', '--kit'], { encoding: 'utf8', maxBuffer: 1 << 26 })
execFileSync('psql', ['-X', '-q', '-o', '/dev/null', '-v', 'ON_ERROR_STOP=1', '-d', DB, '-f', '-'], {
  input: kit,
  stdio: ['pipe', 'inherit', 'inherit'],
})
setInterval(
  () =>
    execFile(
      'psql',
      ['-X', '-q', '-d', DB, '-c', 'call qa.work()'],
      e => e && console.error('compliance worker', e.message),
    ),
  2000,
)

const user = process.env.PGUSER || 'postgres'
const password = process.env.PGPASSWORD ? `:${encodeURIComponent(process.env.PGPASSWORD)}` : ''
const port = process.env.PGPORT || '5432'
const uri = host.startsWith('/')
  ? `postgresql://${user}@/${DB}?host=${encodeURIComponent(host)}&port=${port}`
  : `postgresql://${user}${password}@${host}:${port}/${DB}`
const api = spawn(process.env.POSTGREST || 'postgrest', [], {
  stdio: ['ignore', 'ignore', 'inherit'],
  env: {
    ...process.env,
    PGRST_DB_URI: uri,
    PGRST_DB_SCHEMAS: 'public,core',
    PGRST_DB_EXTRA_SEARCH_PATH: 'public,extensions',
    PGRST_DB_ANON_ROLE: 'anon',
    PGRST_DB_MAX_ROWS: '1000',
    PGRST_JWT_SECRET: SECRET,
    PGRST_SERVER_HOST: '127.0.0.1',
    PGRST_SERVER_PORT: String(API),
    PGRST_LOG_LEVEL: 'error',
  },
})
api.on('exit', code => process.exit(code ?? 1))
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => api.kill())

const b64 = v => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url')
const uuid = k =>
  createHash('md5')
    .update(k)
    .digest('hex')
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
const person = (name, demo = false) => ({
  id: uuid(name),
  aud: 'authenticated',
  role: 'authenticated',
  email: `${name}@portal.bykonsol.com`,
  app_metadata: { provider: 'email', ...(demo && { demo }) },
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
  // two-step sign-in is done, as managers need it; a demo account cannot have it, a name starting with single_ has none yet
  factors:
    demo || name.startsWith('single_')
      ? []
      : [
          {
            id: uuid(`${name}-factor`),
            factor_type: 'totp',
            status: 'verified',
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        ],
})
const signed = claims => {
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}`
  return `${body}.${createHmac('sha256', SECRET).update(body).digest('base64url')}`
}
/** What the server of the app sends as its key (playwright.screens.config.ts) */
const SERVER_KEY = 'screen-tests'
const serverToken = signed({ role: 'service_role' })
/** method: 'password', or 'otp' for a visitor who came in with TRY A DEMO */
function session(name, aal = name?.startsWith('code_') ? 'aal1' : 'aal2', method = 'password') {
  if (!/^[a-z_]+$/.test(name || '')) return null
  const now = Math.floor(Date.now() / 1000)
  const id = randomUUID()
  // the app's session guard signs a person out whose session is not in this table
  psql(DB, '-c', `insert into auth.sessions (id, user_id) values ('${id}', '${uuid(name)}')`)
  const who = person(name, method === 'otp')
  const token = signed({
    sub: uuid(name),
    role: 'authenticated',
    aud: 'authenticated',
    email: person(name).email,
    aal,
    amr: [{ method, timestamp: now }],
    app_metadata: who.app_metadata,
    session_id: id,
    iat: now,
    exp: now + 7200,
  })
  return {
    access_token: token,
    token_type: 'bearer',
    expires_in: 7200,
    expires_at: now + 7200,
    refresh_token: name,
    user: who,
  }
}
const claimsOf = req => {
  const t = (req.headers.authorization || '').split('.')[1]
  return t ? JSON.parse(Buffer.from(t, 'base64url')) : {}
}
const nameOf = req => claimsOf(req).email?.split('@')[0] ?? null

createServer(async (req, res) => {
  const cors = {
    'access-control-allow-origin': req.headers.origin || '*',
    'access-control-allow-headers': req.headers['access-control-request-headers'] || '*',
    'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,HEAD,OPTIONS',
    'access-control-expose-headers': 'content-range',
  }
  const send = (code, body) =>
    res.writeHead(code, { ...cors, 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end()
  const url = new URL(req.url, 'http://x')

  if (url.pathname.startsWith('/rest/v1/')) {
    const headers = { ...req.headers, host: `localhost:${API}` }
    if (req.headers.apikey === SERVER_KEY) headers.authorization = `Bearer ${serverToken}`
    else if (!nameOf(req)) delete headers.authorization // the public key of a visitor is not a token
    const up = request(
      { port: API, host: '127.0.0.1', method: req.method, path: req.url.slice('/rest/v1'.length), headers },
      r => {
        res.writeHead(r.statusCode, { ...r.headers, ...cors })
        r.pipe(res)
      },
    )
    up.on('error', () => send(503, { message: 'data API is starting' }))
    return req.pipe(up)
  }
  let text = ''
  for await (const c of req) text += c
  const body = text && /json/.test(req.headers['content-type'] || '') ? JSON.parse(text) : {}
  if (url.pathname === '/auth/v1/token') {
    const kind = url.searchParams.get('grant_type')
    // coming back from Google: the code is the name of the person
    const name =
      kind === 'pkce' ? body.auth_code : kind === 'refresh_token' ? body.refresh_token : body.email?.split('@')[0]
    if (body.password && body.password !== 'screen-test')
      return send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
    const s = session(name)
    return s ? send(200, s) : send(400, { msg: 'unknown person' })
  }
  // TRY A DEMO: the server asks for a link without a mail and uses it at once; here the link is the name of the person
  if (url.pathname === '/auth/v1/admin/generate_link' && req.headers.apikey === SERVER_KEY) {
    const name = body.email.split('@')[0]
    return send(200, { ...person(name), hashed_token: name, verification_type: 'magiclink' })
  }
  if (url.pathname === '/auth/v1/verify' && body.token_hash) return send(200, session(body.token_hash, 'aal1', 'otp'))
  if (url.pathname === '/auth/v1/user')
    return nameOf(req)
      ? send(200, person(nameOf(req), claimsOf(req).app_metadata?.demo))
      : send(401, { msg: 'no session' })
  // the second step of a person whose name starts with code_: 123456 is right
  if (/^\/auth\/v1\/factors\/[^/]+\/challenge$/.test(url.pathname))
    return send(200, { id: 'c1', type: 'totp', expires_at: 4102444800 })
  if (/^\/auth\/v1\/factors\/[^/]+\/verify$/.test(url.pathname))
    return body.code === '123456' ? send(200, session(nameOf(req), 'aal2')) : send(422, { msg: 'Invalid code' })
  if (url.pathname === '/auth/v1/logout') return res.writeHead(204, cors).end()
  if (url.pathname === '/health') return send(200, {})
  return send(404, { message: 'not part of the screen tests' })
}).listen(PORT, () => console.log(`screen test back end on ${PORT}`))
