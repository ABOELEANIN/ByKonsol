// No screen and no API answer shows how the database is built, and no message that our own functions wrote gets lost.
import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { safeFetch, safeMessage } from '@/infra/supabase/safeErrors'

describe('messages the database writes itself are replaced', () => {
  it.each([
    ['23505', 'duplicate key value violates unique constraint "purchase_orders_no_key"', 'This already exists.'],
    ['23503', 'update or delete on table "users" violates foreign key constraint "x" on table "y"', /still in use/],
    [
      '23503',
      'insert or update on table "stock_move" violates foreign key constraint "stock_move_company_uid_item_code_lot_no_fkey"',
      /^This lot does not exist/,
    ],
    [
      '23503',
      'insert or update on table "commercial_invoice_line" violates foreign key constraint "commercial_invoice_line_company_uid_item_code_fkey"',
      /^This goods\/service code is not on/,
    ],
    [
      '23503',
      'insert or update on table "declaration_line" violates foreign key constraint "declaration_line_origin_country_fkey"',
      /^This country of origin is not in the list/,
    ],
    [
      '23503',
      'insert or update on table "declaration_line" violates foreign key constraint "declaration_line_hs_code_fkey"',
      /^This HS code is not in the list/,
    ],
    ['23502', 'null value in column "tenant_id" of relation "shipments" violates not-null constraint', /missing/],
    ['23514', 'new row for relation "items" violates check constraint "items_qty_check"', /not valid/],
    ['42501', 'permission denied for table users', /permission/],
    ['42501', 'new row violates row-level security policy for table "shipments"', /permission/],
    ['22P02', 'invalid input syntax for type uuid: "secret"', /not valid/],
    ['22001', 'value too long for type character varying(10)', /not valid/],
    ['57014', 'canceling statement due to statement timeout', /too long/],
    ['P0002', 'query returned no rows', /went wrong/],
    ['42P01', 'relation "public.secret" does not exist', /went wrong/],
    ['PGRST202', 'Could not find the function public.fn_x(p_a) in the schema cache', /went wrong/],
    ['XX000', 'anything at all under a code that is never ours', /went wrong/],
    [undefined, 'new row violates row-level security policy', /permission/],
  ])('%s %s', (code, message, shown) => {
    const text = safeMessage(code, message)
    expect(text).toMatch(shown)
    expect(text).not.toMatch(/"|constraint|relation|table|function/)
  })
})

describe('messages for people stay', () => {
  it.each([
    ['P0001', 'This function has 3 assigned step(s). Reassign them first.'],
    ['42501', 'Only the Super Admin can override the deletion guard'],
    ['23514', 'The quantity is higher than what is left on the order'],
    ['P0002', 'Order not found'],
    [undefined, 'The resource was not found'],
  ])('%s %s', (code, message) => expect(safeMessage(code, message)).toBeNull())

  it('every message in our database functions, except one that copies the words of PostgreSQL', () => {
    const sql = readFileSync('supabase/schema/baseline.sql', 'utf8')
    const own = [...sql.matchAll(/raise exception\s+'((?:[^']|'')+)'/gi)].map(m => m[1].replaceAll("''", "'"))
    expect(own.length).toBeGreaterThan(300)
    expect([...new Set(own.filter(m => safeMessage('P0001', m) !== null))]).toEqual([
      'new row violates row-level security policy for table "mdx_rows"',
    ])
  })
})

describe('safeFetch', () => {
  afterEach(() => vi.unstubAllGlobals())
  const ask = async (url: string, status: number, body: unknown) => {
    const text = typeof body === 'string' ? body : JSON.stringify(body)
    vi.stubGlobal('fetch', async () => new Response(text, { status, headers: { 'x-kept': '1' } }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await safeFetch(url)
    return { res, body: await res.text() }
  }
  const DB = 'https://db.example/rest/v1/orders'
  const DUPLICATE = {
    code: '23505',
    message: 'duplicate key value violates unique constraint "k"',
    details: 'Key (no)=(PO-1)',
    hint: null,
  }

  it('keeps the code, the status and the headers; drops the details with the values', async () => {
    const { res, body } = await ask(DB, 409, DUPLICATE)
    expect(res.status).toBe(409)
    expect(res.headers.get('x-kept')).toBe('1')
    expect(JSON.parse(body)).toEqual({ code: '23505', message: 'This already exists.', details: null, hint: null })
  })
  it('does not write rejected values to the log', async () => {
    await ask(DB, 400, { code: '22P02', message: 'invalid input syntax for type uuid: "secret"' })
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('secret')
  })
  it('replaces a page that is not from the database', async () => {
    expect((await ask(DB, 502, '<html>upstream 10.0.0.1</html>')).body).toBe(
      '{"message":"Something went wrong. Please try again."}',
    )
  })
  it('leaves good answers and the sign-in service alone', async () => {
    expect((await ask(DB, 200, DUPLICATE)).body).toBe(JSON.stringify(DUPLICATE))
    const wrong = { message: 'Invalid login credentials' }
    expect((await ask('https://db.example/auth/v1/token', 400, wrong)).body).toBe(JSON.stringify(wrong))
  })
})

it('a code that a migration gives to its own messages is known here, or caught in the database', () => {
  const at = 'supabase/migrations'
  const all = readdirSync(at).map(f => readFileSync(`${at}/${f}`, 'utf8'))
  const used = new Set(all.flatMap(sql => [...sql.matchAll(/using errcode *= *'(\w{5})'/gi)].map(m => m[1])))
  // the reason that an ERP is told comes back as an answer, not as an error (public.fn_orders_receive)
  used.delete('BKMSG')
  // a try of a change that is taken back inside the same function (public.fn_rcv_guarantee_move_save)
  used.delete('BKDRY')
  expect([...used].filter(code => safeMessage(code, 'Choose the order first') !== null)).toEqual([])
})
