// The pages of the portals of the logistics service providers (docs/adr/0079): who gets which page, and where the others go.
import { beforeEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'

const now = vi.hoisted(() => ({ db: {} as object, me: null as object | null }))
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => now.db }))
vi.mock('@/infra/session/me', () => ({ getMe: async () => now.me }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({}),
  notFound: () => {
    throw new Error('not found')
  },
  redirect: (to: string) => {
    throw new Error(`to ${to}`)
  },
}))
import ClaimBillPage from '@/app/(dashboard)/claim-requests/[id]/page'
import ClaimBillsPage from '@/app/(dashboard)/claim-requests/page'
import BillPage from '@/app/(dashboard)/provider-invoices/[id]/page'
import BillsPage from '@/app/(dashboard)/provider-invoices/page'
import BrokerPage from '@/app/(dashboard)/provider/broker/page'
import ClaimPage from '@/app/(dashboard)/provider/claim-requests/[id]/page'
import NewClaimPage from '@/app/(dashboard)/provider/claim-requests/new/page'
import InvoicePage from '@/app/(dashboard)/provider/invoices/[id]/page'
import NewInvoicePage from '@/app/(dashboard)/provider/invoices/new/page'
import JobPage from '@/app/(dashboard)/provider/jobs/[id]/page'
import FirstPage from '@/app/(dashboard)/provider/page'
import TruckerPage from '@/app/(dashboard)/provider/trucker/page'

const answers = (of: Record<string, unknown>) => (now.db = fakeDb(of).db)
const id = { params: Promise.resolve({ id: 'x' }) }
const search = { searchParams: Promise.resolve({ customer: 'n', job: 'j1' }) }
const trucker = { organization_name: 'Delta Road', provider: ['BRKR', 'TRKR'] }
beforeEach(() => {
  now.me = trucker
  answers({})
})

it('nobody signed in goes to the sign-in, an organization without a portal to its own page', async () => {
  now.me = null
  for (const page of [FirstPage(), TruckerPage(), JobPage(id), BillsPage(), BillPage(id)])
    await expect(page).rejects.toThrow('to /login')
  now.me = { organization_name: 'Nile', provider: [] }
  await expect(FirstPage()).rejects.toThrow('to /open?to=%2Fportal')
})

it('a provider starts on its first portal and opens only its own ones', async () => {
  await expect(FirstPage()).rejects.toThrow('to /open?to=%2Fprovider%2Ftrucker')
  const home = { money: true, jobs: [], invoices: [] }
  answers({ 'rpc.fn_provider_home': home })
  expect((await BrokerPage()).props).toEqual({ kind: 'BRKR', home, organization: 'Delta Road' })
  answers({ 'rpc.fn_provider_home': null })
  await expect(TruckerPage()).rejects.toThrow('to /open?to=%2Fportal')
  now.me = { ...trucker, provider: ['TRKR'] }
  await expect(BrokerPage()).rejects.toThrow('to /open?to=%2Fprovider%2Ftrucker')
})

it('a job or an invoice of somebody else is not found', async () => {
  await expect(JobPage(id)).rejects.toThrow('not found')
  await expect(InvoicePage(id)).rejects.toThrow('not found')
  await expect(BillPage(id)).rejects.toThrow('not found')
  answers({
    'rpc.fn_provider_job': { id: 'x' },
    'rpc.fn_provider_invoice': { id: 'x', side: 'PROVIDER', kind: 'INVOICE' },
  })
  expect((await JobPage(id)).props.first).toEqual({ id: 'x' })
  expect((await InvoicePage(id)).props.above).toEqual(['/provider/trucker', 'SERVICE PROVIDER'])
  await expect(BillPage(id)).rejects.toThrow('not found')
  answers({ 'rpc.fn_provider_invoice': { id: 'x', side: 'CUSTOMER', kind: 'INVOICE' } })
  expect((await BillPage(id)).props.first.side).toBe('CUSTOMER')
})

it('a new invoice knows each customer once, and is only for those who may see money', async () => {
  const jobs = [{ customer_id: 'n', customer: 'Nile', status: 'OPEN' }]
  answers({ 'rpc.fn_provider_home': { money: true, jobs, invoices: [] } })
  expect((await NewInvoicePage(search)).props).toEqual({
    ...{ customers: [{ id: 'n', name: 'Nile' }], customer: 'n', job: 'j1', back: '/provider/trucker' },
  })
  answers({ 'rpc.fn_provider_home': { money: false, jobs, invoices: null } })
  await expect(NewInvoicePage(search)).rejects.toThrow('to /open?to=%2Fprovider%2Ftrucker')
})

it('the invoices of service providers are for the Logistics Manager and admins', async () => {
  now.me = { portal_role: 'internal_user' }
  await expect(BillsPage()).rejects.toThrow('to /open?to=%2Finbox')
  answers({ 'rpc.fn_provider_bills': [{ id: 'i1' }] })
  now.me = { portal_role: 'logistics_manager', organization_name: 'Nile' }
  expect((await BillsPage()).props).toEqual({ rows: [{ id: 'i1' }], organization: 'Nile' })
  now.me = { isPlatformAdmin: true }
  expect((await BillsPage()).props.organization).toBe('')
})

it('a claim request opens on its own pages, never on those of an invoice', async () => {
  answers({ 'rpc.fn_provider_invoice': { id: 'x', side: 'PROVIDER', kind: 'CLAIM' } })
  expect((await ClaimPage(id)).props.above).toEqual(['/provider/trucker', 'SERVICE PROVIDER'])
  await expect(InvoicePage(id)).rejects.toThrow('not found')
  await expect(ClaimBillPage(id)).rejects.toThrow('not found')
  answers({ 'rpc.fn_provider_invoice': { id: 'x', side: 'CUSTOMER', kind: 'CLAIM' } })
  expect((await ClaimBillPage(id)).props.above).toEqual(['/claim-requests', 'CLAIM REQUESTS'])
  await expect(BillPage(id)).rejects.toThrow('not found')
  const jobs = [{ customer_id: 'n', customer: 'Nile', status: 'OPEN' }]
  answers({ 'rpc.fn_provider_home': { money: true, jobs, invoices: [] } })
  expect((await NewClaimPage(search)).props).toMatchObject({ kind: 'CLAIM', job: 'j1' })
  now.me = { portal_role: 'logistics_manager', organization_name: 'Nile' }
  answers({ 'rpc.fn_provider_bills': [{ id: 'k1' }] })
  expect((await ClaimBillsPage()).props).toEqual({ rows: [{ id: 'k1' }], organization: 'Nile', kind: 'CLAIM' })
  now.me = { portal_role: 'internal_user' }
  await expect(ClaimBillsPage()).rejects.toThrow('to /open?to=%2Finbox')
  now.me = null
  await expect(ClaimBillsPage()).rejects.toThrow('to /login')
  await expect(ClaimBillPage(id)).rejects.toThrow('to /login')
})
