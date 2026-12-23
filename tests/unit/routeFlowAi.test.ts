import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { answer, fakeDb } from './support/fakeDb'

// The AI boxes of a workflow (src/app/api/flow/ai): what each box gives back, and when it stops and asks a person.
const now = vi.hoisted(() => ({ admin: {}, web: vi.fn(), pdf: vi.fn() }))
vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => now.admin }))
vi.mock('@/infra/http/fetchPublic', () => ({ callPublic: now.web, fetchPublic: now.pdf }))
const { POST } = await import('@/app/api/flow/ai/route')

type Block = { type: string; [more: string]: unknown }
const uses = (name: string, input: object, id = 'u1'): Block => ({ type: 'tool_use', id, name, input })
const says = (text: string): Block => ({ type: 'text', text })
const finish = (confidence: number) => [says('done'), uses('finish', { answer: 'Sent', confidence })]
const JOB = {
  ...{
    api_key: 'key',
    model: 'claude-sonnet',
    kind: 'AI_AGENT',
    label: null,
    config: {},
    is_test: false,
    test_opts: null,
  },
  ...{
    context: { company: 'Nile' },
    knowledge: [{ title: 'Prices', content: 'FOB only' }],
    memory_key: null,
    memory: [],
  },
  ...{ state: null, decision: null, goal: 'Ask for the B/L', text: 'Where is my container?', instruction: 'Answer it' },
}

/** Runs one box: these answers of the AI service, one after the other. */
async function box(job: object, answers: (Block[] | Response)[], more: object = {}) {
  const asked: { messages: { role: string; content: unknown }[]; system: string; [k: string]: unknown }[] = []
  vi.stubGlobal('fetch', async (_: string, init: { body: string }) => {
    asked.push(JSON.parse(init.body))
    const next = answers.shift()
    if (next instanceof Response) return next
    return Response.json({ content: next, usage: { input_tokens: 1000, output_tokens: 100 } })
  })
  const db = fakeDb({ 'rpc.fn_flow_ai_job': { ...JOB, ...job }, ...more })
  now.admin = db.db
  const res = await answer(
    await POST(
      new Request('https://example.com', {
        ...{ method: 'POST', headers: { 'x-flow-secret': 's' }, body: JSON.stringify({ ship: 'S', node: 'N' }) },
      }) as never,
    ),
  )
  const done = db.last('rpc.fn_flow_ai_done', 'call') as { p_result: Record<string, never> } | undefined
  const paused = db.last('rpc.fn_flow_ai_pause', 'call') as { p_pending: object; p_ai: object } | undefined
  return { db, res, asked, result: done?.p_result as Record<string, unknown> | undefined, paused }
}
afterEach(() => {
  now.web.mockReset()
  now.pdf.mockReset()
})

describe('sorting', () => {
  const config = { categories: [{ name: 'DELAY', description: 'late' }, { name: 'PRICE' }] }
  it('takes the path of the category', async () => {
    const { result, asked } = await box({ kind: 'AI_ROUTER', config }, [
      [uses('choose', { category: 'DELAY', confidence: 0.9, reason: 'late' })],
    ])
    expect(result).toMatchObject({
      outcome: 'DELAY',
      vars: { category: 'DELAY', confidence: 0.9 },
      note: 'Chose DELAY',
    })
    expect(result?.ai).toMatchObject({ usage: { input: 1000, output: 100 }, cost_usd: 0.0045 })
    expect(asked[0].system).toMatch(/FOB only/)
    expect(asked[0].tool_choice).toEqual({ type: 'tool', name: 'choose' })
  })
  it.each([
    [0.59, {}, 'FALLBACK'],
    [0.6, {}, 'PRICE'],
    [0.6, { min_confidence: 0.8 }, 'FALLBACK'],
  ])('sure for %d with %o: %s', async (confidence, more, outcome) => {
    const { result } = await box({ kind: 'AI_ROUTER', config: { ...config, ...more } }, [
      [uses('choose', { category: 'PRICE', confidence, reason: '' })],
    ])
    expect(result?.outcome).toBe(outcome)
  })
})

describe('reading fields', () => {
  const config = {
    fields: [
      { key: 'bl', label: 'B/L' },
      { key: 'eta', type: 'date' },
      { key: 'boxes', type: 'number' },
    ],
  }
  const found = [uses('fields', { bl: 'M1', eta: '', boxes: 2, confidence: 0.9 })]
  it('gives the values and counts the ones it found', async () => {
    const { result, asked } = await box({ kind: 'AI_EXTRACT', config }, [found])
    expect(result).toMatchObject({ outcome: null, vars: { bl: 'M1', boxes: 2 }, note: 'Found 2 of 3 fields' })
    const [tool] = asked[0].tools as { input_schema: { properties: object } }[]
    expect(tool.input_schema.properties).toMatchObject({
      boxes: { type: 'number' },
      eta: { description: 'YYYY-MM-DD' },
    })
    expect(now.pdf).not.toHaveBeenCalled()
  })
  it('reads the PDF behind a link, and the text alone when the PDF cannot be fetched', async () => {
    const text = 'See https://files.example/bl.pdf?x=1 please'
    now.pdf.mockResolvedValueOnce(new TextEncoder().encode('PDF').buffer).mockResolvedValueOnce(null)
    const kinds = (asked: { messages: { content: unknown }[] }[]) =>
      (asked[0].messages[0].content as Block[]).map(b => b.type)
    const one = await box({ kind: 'AI_EXTRACT', config, text }, [[...found]])
    expect(now.pdf).toHaveBeenCalledWith('https://files.example/bl.pdf?x=1', {
      maxBytes: 10_000_000,
      timeoutMs: 12_000,
    })
    expect(kinds(one.asked)).toEqual(['document', 'text'])
    expect(kinds((await box({ kind: 'AI_EXTRACT', config, text }, [[...found]])).asked)).toEqual(['text'])
  })
})

describe('writing and checking', () => {
  it.each([
    [{ style: 'translate', language: 'Arabic' }, /Translate into Arabic/, false],
    [{ style: 'summary', language: 'French' }, /short, clear summary/, true],
    [{ style: 'reply' }, /polite, professional reply/, false],
  ])('%o', async (config, how, inSystem) => {
    const { asked, result } = await box({ kind: 'AI_WRITE', config }, [[says('Dear all')]])
    expect(asked[0].messages[0].content).toMatch(how)
    expect(/Write in French/.test(asked[0].system)).toBe(inSystem)
    expect(result).toMatchObject({ outcome: null, vars: { text: 'Dear all' }, note: '8 characters written' })
  })
  it('no text: the fallback path', async () => {
    expect((await box({ kind: 'AI_WRITE' }, [[]])).result?.outcome).toBe('FALLBACK')
  })
  it.each([
    [{ safe: true, problems: [], confidence: 0.9 }, 'YES', 'Passed the checks'],
    [{ safe: true, problems: [], confidence: 0.4 }, 'NO', 'Blocked: '],
    [{ safe: false, problems: ['rude', 'made up'], confidence: 1 }, 'NO', 'Blocked: rude; made up'],
    [{}, 'NO', 'Blocked: '],
  ])('the guard with the verdict %o says %s', async (verdict, outcome, note) => {
    const { result, asked } = await box(
      { kind: 'AI_GUARD', config: { checks: { tone: false, personal: true, custom: 'no prices' } } },
      [[uses('verdict', verdict)]],
    )
    expect(result).toMatchObject({ outcome, note })
    expect(asked[0].messages[0].content).toMatch(/made-up facts.*personal data.*this rule: no prices/)
    expect(asked[0].messages[0].content).not.toMatch(/abusive/)
  })
})

describe('the agent', () => {
  const email = { type: 'email' }
  const hook = { type: 'webhook', name: 'Port Site!', url: 'https://port.example', headers: { a: 'b' } }

  it('uses a tool of the database, then finishes, and remembers the talk', async () => {
    const { result, db, asked } = await box(
      {
        config: { tools: [{ type: 'notify', department_ids: ['D'] }, { type: 'lookup' }, { type: 'knowledge' }] },
        memory_key: 'k',
        memory: [{ role: 'user', content: 'before' }],
      },
      [[uses('notify_team', { message: 'hi' })], finish(0.9)],
      { 'rpc.fn_flow_ai_tool': { sent: 3 } },
    )
    expect(db.last('rpc.fn_flow_ai_tool', 'call')).toMatchObject({
      p_tool: 'notify',
      p_args: { message: 'hi', department_ids: ['D'] },
    })
    expect((asked[0].tools as { name: string }[]).map(t => t.name)).toEqual([
      'notify_team',
      'lookup_shipment',
      'search_knowledge',
      'finish',
    ])
    expect(asked[1].messages.at(-1)).toEqual({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'u1', content: '{"sent":3}' }],
    })
    expect(result).toMatchObject({
      outcome: null,
      vars: { answer: 'Sent', confidence: 0.9 },
      note: 'Goal done',
      memory_key: 'k',
    })
    expect(result?.memory).toEqual([
      { role: 'user', content: 'before' },
      { role: 'user', content: 'Ask for the B/L' },
      { role: 'assistant', content: 'Sent' },
    ])
  })

  it('unsure, or stopping without an end: the fallback path', async () => {
    expect((await box({}, [finish(0.2)])).result).toMatchObject({
      outcome: 'FALLBACK',
      note: expect.stringMatching(/^Unsure/),
    })
    expect((await box({}, [[says('hmm')]])).result).toMatchObject({
      outcome: 'FALLBACK',
      note: 'The AI stopped without finishing',
    })
  })

  it('stops at its limits of actions and of cost', async () => {
    const again = () => [uses('search_knowledge', { query: 'x' })]
    const config = { tools: [{ type: 'knowledge' }] }
    const steps = await box({ config: { ...config, max_steps: 2 } }, [again(), again(), again()])
    expect(steps.asked).toHaveLength(2)
    expect(steps.result?.note).toBe('Stopped: reached the limit of 2 actions')
    const cost = await box({ config: { ...config, max_cost: 0.004 } }, [again(), again()])
    expect(cost.asked).toHaveLength(1)
    expect(cost.result?.note).toBe('Stopped: the AI cost went over $0.004')
  })

  it('an unknown tool is told to the AI, not run', async () => {
    const { asked, db } = await box({}, [[uses('drop_tables', {})], finish(1)])
    expect(asked[1].messages.at(-1)?.content).toEqual([
      { type: 'tool_result', tool_use_id: 'u1', content: 'Unknown tool', is_error: true },
    ])
    expect(db.calls.some(c => c.on === 'rpc.fn_flow_ai_tool')).toBe(false)
  })

  it('calls an outside tool, and in a test run only when asked to', async () => {
    now.web.mockResolvedValue({ status: 200, text: 'ok' })
    const call = () => [uses('call_port_site_', { payload: { bl: 1 } })]
    await box({ config: { tools: [{ ...hook, approval: false }] } }, [call(), finish(1)])
    expect(now.web).toHaveBeenCalledWith(
      'https://port.example',
      expect.objectContaining({
        method: 'POST',
        body: '{"bl":1}',
        headers: { 'content-type': 'application/json', a: 'b' },
      }),
    )
    now.web.mockClear()
    const test = await box({ config: { tools: [hook] }, is_test: true }, [call(), finish(1)])
    expect(now.web).not.toHaveBeenCalled()
    expect(test.asked[1].messages.at(-1)?.content).toEqual([
      expect.objectContaining({ content: expect.stringMatching(/dry_run/) }),
    ])
    now.web.mockResolvedValue(null)
    const down = await box({ config: { tools: [hook] }, is_test: true, test_opts: { live_calls: true } }, [
      call(),
      finish(1),
    ])
    expect(down.asked[1].messages.at(-1)?.content).toEqual([
      expect.objectContaining({ content: expect.stringMatching(/could not be reached/) }),
    ])
  })

  it.each([
    ['an e-mail', email, 'send_email', { to: 'a@b.example' }],
    ['a call to another app', hook, 'call_port_site_', { payload: {} }],
  ])('%s waits for a person when nobody chose anything', async (_, tool, name, input) => {
    const { paused, db } = await box({ config: { tools: [tool] } }, [[uses(name, input)]])
    expect(paused?.p_pending).toMatchObject({ name, input })
    expect(now.web).not.toHaveBeenCalled()
    expect(db.calls.some(c => (c.value as { p_tool?: string })?.p_tool === 'send_email')).toBe(false)
  })

  it('and goes at once when the question was switched off', async () => {
    const { paused, db } = await box({ config: { tools: [{ ...email, approval: false }] } }, [
      [uses('send_email', { to: 'a@b.example' })],
      finish(1),
    ])
    expect(paused).toBeUndefined()
    expect(db.last('rpc.fn_flow_ai_tool', 'call')).toMatchObject({
      p_tool: 'send_email',
      p_args: { to: 'a@b.example' },
    })
  })

  it('an address that is not allowed is told to the AI, and nobody is asked', async () => {
    const { paused, asked, result } = await box(
      { config: { tools: [email] } },
      [[uses('send_email', { to: 'x@y.example' })], finish(1)],
      { 'rpc.fn_flow_ai_tool': { error: { message: 'offline' } } },
    )
    expect(paused).toBeUndefined()
    expect(JSON.stringify(asked[1].messages.at(-1))).toMatch(/offline/)
    expect(result?.outcome).toBeNull()
    const listed = await box({ config: { tools: [email] } }, [[uses('send_email', { to: 'x@y.example' })], finish(1)], {
      'rpc.fn_flow_ai_tool': () => ({ ['error']: 'Not on the list' }),
    })
    expect(listed.paused).toBeUndefined()
  })

  it('a risky tool waits for a person, and nothing after it is run', async () => {
    const { res, paused, result, db } = await box(
      { config: { tools: [{ ...email, approval: true }, { type: 'lookup' }] } },
      [
        [
          says('I will write'),
          uses('send_email', { to: 'a@b.example' }),
          uses('lookup_shipment', { reference: 'R' }, 'u2'),
        ],
      ],
    )
    expect(res).toEqual({ status: 200, ok: true, paused: true })
    expect(result).toBeUndefined()
    expect(paused?.p_pending).toMatchObject({
      id: 'u1',
      name: 'send_email',
      summary: 'The AI wants to email a@b.example',
    })
    expect(paused?.p_ai).toMatchObject({
      actions: 0,
      partial: [{ tool_use_id: 'u2', content: expect.stringMatching(/^Not run/) }],
    })
    expect(
      db.calls.filter(c => c.on === 'rpc.fn_flow_ai_tool').map(c => (c.value as { p_tool: string }).p_tool),
    ).toEqual(['check_email'])
  })

  it.each([
    [true, 1, 'allowed by Mona'],
    [false, 0, 'refused by Mona'],
  ])('goes on after the answer %s', async (approve, sent, note) => {
    const pending = { id: 'u1', name: 'send_email', input: { to: 'a@b.example' }, tool: 'send_email', summary: '' }
    const state = {
      pending,
      steps: [],
      usage: { input: 5, output: 5 },
      messages: [{ role: 'user', content: 'Goal' }],
      actions: 0,
      partial: [],
    }
    const { result, db, asked } = await box(
      { config: { tools: [{ ...email, approval: true }] }, state, decision: { approve, by: 'Mona' } },
      [finish(1)],
    )
    expect(db.calls.filter(c => c.on === 'rpc.fn_flow_ai_tool')).toHaveLength(sent)
    expect(result?.ai).toMatchObject({ steps: [{ note }, { note: 'finished' }], usage: { input: 1005, output: 105 } })
    expect(JSON.stringify(asked[0].messages)).toMatch(approve ? /u1/ : /refused this action/)
  })
})

describe('an agent that runs out of time', () => {
  const START = new Date('2026-12-23T10:00:00Z')
  const config = { tools: [{ type: 'lookup' }] }
  const look = (id: string) => [uses('lookup_shipment', { reference: 'R' }, id)]
  /** Every answer of the database takes this long. */
  const slow = (seconds: number) => ({
    'rpc.fn_flow_ai_tool': () => {
      vi.setSystemTime(Date.now() + seconds * 1000)
      return { found: true }
    },
  })
  beforeEach(() => void vi.useFakeTimers({ now: START, toFake: ['Date'] }))
  afterEach(() => void vi.useRealTimers())

  it('stops before the server does, takes the fallback and keeps the steps', async () => {
    const { result, asked } = await box({ config }, [look('a'), look('b'), look('c'), finish(1)], slow(22))
    expect(asked).toHaveLength(2)
    expect(result).toMatchObject({ outcome: 'FALLBACK', note: 'Stopped: out of time' })
    expect((result?.ai as { steps: object[] }).steps).toHaveLength(2)
    expect(Date.now() - START.getTime()).toBeLessThan(60_000)
  })

  it('an AI service that does not answer: the fallback, with the steps before it', async () => {
    const waits: number[] = []
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
      waits.push(ms)
      return new AbortController().signal
    })
    const late = Object.assign(new Response(), { json: () => Promise.reject(new DOMException('x', 'TimeoutError')) })
    const { result } = await box({ config }, [look('a'), look('b'), late], slow(15))
    // 25 seconds for one answer, and never more than what is left of the 45
    expect(waits).toEqual([25_000, 25_000, 15_000])
    expect(result).toMatchObject({ outcome: 'FALLBACK', error: expect.stringMatching(/did not answer in time/) })
    expect((result?.ai as { steps: object[]; usage: object }).steps).toMatchObject([
      { tool: 'lookup_shipment' },
      { tool: 'lookup_shipment' },
      { note: expect.stringMatching(/in time/) },
    ])
    vi.restoreAllMocks()
  })
})

describe('the log of an agent', () => {
  const args = (db: Awaited<ReturnType<typeof box>>['db']) =>
    db.calls
      .filter(c => c.on === 'rpc.fn_flow_ai_tool')
      .map(c => c.value as { p_tool: string; p_args: { _run: string } })
  const hook = { type: 'webhook', name: 'Port', url: 'https://port.example/x?key=secret', approval: false }

  it('a call to another app is written down before it is made, and its answer after it', async () => {
    const order: string[] = []
    now.web.mockImplementation(async () => {
      order.push('call')
      return { status: 503, text: 'busy' }
    })
    const { db } = await box({ config: { tools: [hook] } }, [[uses('call_port', { payload: { a: 1 } })], finish(1)], {
      'rpc.fn_flow_ai_tool': (c: { value: { p_tool: string } }) => {
        order.push(c.value.p_tool)
        return { ok: true }
      },
    })
    expect(order).toEqual(['webhook_start', 'call', 'webhook_done'])
    // the address without its keys
    expect(args(db)[0].p_args).toMatchObject({ name: 'call_port', host: 'port.example', input: { payload: { a: 1 } } })
    expect(args(db)[1].p_args).toMatchObject({ name: 'call_port', answer: 'HTTP 503' })
  })

  it('what the database refuses is not called', async () => {
    const { asked } = await box({ config: { tools: [hook] } }, [[uses('call_port', {})], finish(1)], {
      'rpc.fn_flow_ai_tool': { error: { message: 'A person has to allow this action first' } },
    })
    expect(now.web).not.toHaveBeenCalled()
    expect(JSON.stringify(asked[1].messages.at(-1))).toMatch(/has to allow/)
  })

  it('all actions of a run carry its name, also after a person answered', async () => {
    const tools = [{ type: 'notify' }, { type: 'email' }]
    const first = await box({ config: { tools } }, [
      [uses('notify_team', { message: 'a' }), uses('send_email', { to: 'a@b.example' }, 'u2')],
    ])
    const run = args(first.db)[0].p_args._run
    expect(run).toMatch(/^[0-9a-f-]{36}$/)
    const state = first.paused?.p_ai as { run: string }
    expect(state.run).toBe(run)
    const next = await box({ config: { tools }, state, decision: { approve: true, by: 'Mona' } }, [finish(1)])
    expect(args(next.db)[0]).toMatchObject({ p_tool: 'send_email', p_args: { _run: run } })
    const other = await box({ config: { tools } }, [[uses('notify_team', { message: 'a' })], finish(1)])
    expect(args(other.db)[0].p_args._run).not.toBe(run)
  })
})

describe('when something is wrong', () => {
  const post = (secret: string, body: object) =>
    POST(
      new Request('https://example.com', {
        method: 'POST',
        headers: { 'x-flow-secret': secret },
        body: JSON.stringify(body),
      }) as never,
    )
  it('refuses without the secret, and with a wrong one', async () => {
    expect((await post('', { ship: 'S', node: 'N' })).status).toBe(400)
    now.admin = fakeDb({ 'rpc.fn_flow_ai_job': { error: { message: 'Wrong secret' } } }).db
    expect(await answer(await post('x', { ship: 'S', node: 'N' }))).toEqual({
      status: 403,
      ok: false,
      error: 'Wrong secret',
    })
  })
  it('a box that is answered already is left alone', async () => {
    const { res, result } = await box({ skip: true }, [])
    expect(res).toEqual({ status: 200, ok: true, skipped: true })
    expect(result).toBeUndefined()
  })
  it.each([
    ['AI_GUARD', { api_key: '' }, 'NO', 'No AI service key is saved'],
    ['AI_WRITE', {}, 'FALLBACK', 'Overloaded'],
    ['AI_WRITE', { bare: true }, 'FALLBACK', 'The AI service answered 529'],
  ])('%s with %o takes the safe path %s', async (kind, more, outcome, error) => {
    const refused =
      'bare' in more
        ? new Response('x', { status: 529 })
        : Response.json({ error: { message: 'Overloaded' } }, { status: 529 })
    expect((await box({ kind, ...more }, [refused])).result).toMatchObject({ outcome, error, note: error })
  })
  it('an answer the database refuses is told', async () => {
    const { res } = await box({ kind: 'AI_WRITE' }, [[says('x')]], {
      'rpc.fn_flow_ai_done': { error: { message: 'gone' } },
    })
    expect(res).toEqual({ status: 500, ok: false, error: 'gone' })
  })
})
