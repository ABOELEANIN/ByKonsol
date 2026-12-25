// Jobs that fetch aircraft and airports: each job ends with its own result, and none stops the others.
import { beforeEach, expect, it, vi } from 'vitest'
import { CONNECTORS } from '@/features/intel/lib/connectors'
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
  endpoint: 'airports_csv',
  params: {},
  ...more,
})
const csv = [
  'ident,type,name,latitude_deg,longitude_deg,iso_country,municipality,iata_code',
  'HECA,large_airport,Cairo International Airport,30.1,31.4,EG,Cairo,CAI',
].join('\n')
const fetchImpl = vi.fn(() => Promise.resolve(new Response(csv)))
// a provider that may not run before its key is there
CONNECTORS.keyed = {
  provider: 'KEYED',
  requiredEnv: ['KEYED_API_KEY'],
  run: () => Promise.reject(new Error('refused')),
  test: () => Promise.reject(new Error('refused')),
}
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
    job({ id: 2, job_key: 'key', connector: 'keyed' }),
    job({ id: 3, job_key: 'airports', connector: 'ourairports' }),
  ]
  const out = await run()
  expect(out.map(o => [o.job_key, o.ok])).toEqual([
    ['none', false],
    ['key', false],
    ['airports', true],
  ])
  expect(out[1].error).toBe('Missing environment variable(s): KEYED_API_KEY')
  expect(out[2]).toMatchObject({ fetched: 1, inserted: 1, updated: 2 })
  expect(finished().map(f => [f.p_job_id, f.p_ok])).toEqual([
    [1, false],
    [2, false],
    [3, true],
  ])
  expect(said.some(s => s.fn === 'fn_intel_log_call' && s.args.p_status === 200)).toBe(true)
})

it('rows that cannot be saved make the job fail, with the reason', async () => {
  jobs = [job({ connector: 'ourairports' })]
  refuse = 'fn_intel_upsert_airports'
  expect((await run())[0].error).toBe('fn_intel_upsert_airports: full')
  expect(finished()[0].p_ok).toBe(false)
})

it('a result that cannot be written down is not called done', async () => {
  jobs = [job({ connector: 'ourairports' })]
  refuse = 'fn_intel_finish_job'
  expect((await run())[0]).toMatchObject({ ok: false, error: 'full' })
})

it('jobs that cannot be read are an error, not an empty list', async () => {
  refuse = 'fn_intel_claim_jobs'
  await expect(run()).rejects.toThrow('fn_intel_claim_jobs: full')
})

it('the test of a provider says what is missing', async () => {
  expect((await testProvider(db, {}, 'nobody')).detail).toMatch(/no connector/)
  expect((await testProvider(db, {}, 'keyed')).detail).toMatch(/KEYED_API_KEY/)
  expect(await testProvider(db, { KEYED_API_KEY: 'x' }, 'keyed')).toEqual({ ok: false, detail: 'refused' })
})
