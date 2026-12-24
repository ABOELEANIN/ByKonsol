// Jobs that fetch weather, aircraft and airports: each job ends with its own result, and none stops the others.
import { beforeEach, expect, it, vi } from 'vitest'
import { runDueJobs, testProvider } from '@/features/intel/lib/sync'

type Args = Record<string, unknown>
let said: { fn: string; args: Args }[]
let jobs: Args[]
let refuse: string
const db = {
  rpc: (fn: string, args: Args) => {
    said.push({ fn, args })
    if (fn === refuse) return Promise.resolve({ data: null, error: { message: 'full' } })
    if (fn === 'fn_intel_claim_jobs') return Promise.resolve({ data: jobs, error: null })
    return Promise.resolve({ data: { inserted: 1, updated: 2 }, error: null })
  },
} as unknown as Parameters<typeof runDueJobs>[0]
const job = (more: Args) => ({
  id: 1,
  job_key: 'k',
  provider: 'P',
  endpoint: 'metar',
  params: { ids: 'HECA' },
  ...more,
})
const fetchImpl = vi.fn(() => Promise.resolve(new Response('METAR HECA 010500Z 03512KT CAVOK 21/10 Q1016')))
const run = () => runDueJobs(db, {}, { ctx: { fetchImpl: fetchImpl as unknown as typeof fetch } })
const finished = () => said.filter(s => s.fn === 'fn_intel_finish_job').map(s => s.args)

beforeEach(() => {
  said = []
  jobs = []
  refuse = ''
})

it('one job fails, the next still runs, and both have their result', async () => {
  jobs = [
    job({ id: 1, job_key: 'none', connector: 'unknown' }),
    job({ id: 2, job_key: 'key', connector: 'airlabs' }),
    job({ id: 3, job_key: 'weather', connector: 'awc' }),
  ]
  const out = await run()
  expect(out.map(o => [o.job_key, o.ok])).toEqual([
    ['none', false],
    ['key', false],
    ['weather', true],
  ])
  expect(out[1].error).toBe('Missing environment variable(s): AIRLABS_API_KEY')
  expect(out[2]).toMatchObject({ fetched: 1, inserted: 1, updated: 2 })
  expect(finished().map(f => [f.p_job_id, f.p_ok])).toEqual([
    [1, false],
    [2, false],
    [3, true],
  ])
  expect(said.some(s => s.fn === 'fn_intel_log_call' && s.args.p_status === 200)).toBe(true)
})

it('rows that cannot be saved make the job fail, with the reason', async () => {
  jobs = [job({ connector: 'awc' })]
  refuse = 'fn_intel_upsert_weather'
  expect((await run())[0].error).toBe('fn_intel_upsert_weather: full')
  expect(finished()[0].p_ok).toBe(false)
})

it('a result that cannot be written down is not called done', async () => {
  jobs = [job({ connector: 'awc' })]
  refuse = 'fn_intel_finish_job'
  expect((await run())[0]).toMatchObject({ ok: false, error: 'full' })
})

it('jobs that cannot be read are an error, not an empty list', async () => {
  refuse = 'fn_intel_claim_jobs'
  await expect(run()).rejects.toThrow('fn_intel_claim_jobs: full')
})

it('the test of a provider says what is missing', async () => {
  expect((await testProvider(db, {}, 'nobody')).detail).toMatch(/no connector/)
  expect((await testProvider(db, {}, 'airlabs')).detail).toMatch(/AIRLABS_API_KEY/)
  expect((await testProvider(db, { AIRLABS_API_KEY: 'x' }, 'airlabs')).ok).toBe(false)
})
