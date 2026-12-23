// A WhatsApp message that Meta delivers twice, also at the same moment, is handled and answered once.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnyDb } from '@/infra/supabase/types'
import type { WaRow } from '@/features/messaging/data/waInbound'
import { handleIncoming, type WaMessage } from '@/features/messaging/lib/waInbound'
import * as api from '@/features/messaging/data/api'
import * as data from '@/features/messaging/data/waInbound'
import * as meta from '@/features/messaging/lib/whatsapp'

vi.mock('@/features/messaging/data/api')
vi.mock('@/features/messaging/data/waInbound')
vi.mock('@/features/messaging/lib/whatsapp')

const db = {} as AnyDb
const saved: WaRow[] = []
const message = (m: Partial<WaMessage>): WaMessage => ({ id: 'wamid.1', from: '+20 100', type: 'text', ...m })
const answer = <T>(value: T) => ({ data: value, error: null }) as never
const replies = () => vi.mocked(meta.sendText).mock.calls.map(c => c[1])

beforeEach(() => {
  vi.resetAllMocks()
  saved.length = 0
  // both deliveries look before either has saved: the case the old check could not see
  vi.mocked(data.alreadySaved).mockResolvedValue(false)
  vi.mocked(data.saveIncoming).mockImplementation(async (_db, row) => {
    if (saved.some(s => s.wa_id === row.wa_id)) return false
    saved.push(row)
    return true
  })
  vi.mocked(data.lastShipmentOfPhone).mockResolvedValue(null)
  vi.mocked(data.shipmentOfMessage).mockResolvedValue(null)
  vi.mocked(data.shipmentReference).mockResolvedValue('FIN-1')
  vi.mocked(data.stepShipment).mockResolvedValue({ id: 'step', shipment_id: 'ship' })
  vi.mocked(data.storeMedia).mockResolvedValue(true)
  vi.mocked(meta.sendText).mockResolvedValue({ id: 'out' })
  vi.mocked(meta.fetchMedia).mockResolvedValue({ data: new ArrayBuffer(1), mime: 'image/jpeg' })
  vi.mocked(api.waUserByPhone).mockReturnValue(answer({ user_id: 'u', name: 'N', organization_id: 'c', company: 'C' }))
  vi.mocked(api.waMatchShipment).mockReturnValue(answer(null))
  vi.mocked(api.waOpenShipments).mockReturnValue(answer([{ reference: 'FIN-1' }]))
  vi.mocked(api.waStepAction).mockReturnValue(answer({ ok: true, reference: 'FIN-1', step: 'Unload' }))
  vi.mocked(api.waConfirmLink).mockReturnValue(answer({ ok: true, user_id: 'u', name: 'N', company: 'C' }))
})

const DONE = message({ type: 'button', button: { payload: 'ss:step:done', text: 'DONE' } })

describe('the same message twice at the same moment', () => {
  it('completes a step once and answers once', async () => {
    await Promise.all([handleIncoming(db, DONE), handleIncoming(db, DONE)])
    expect(api.waStepAction).toHaveBeenCalledTimes(1)
    expect(replies()).toEqual(['✓ FIN-1 · "Unload" marked done.'])
  })
  it('uses a link code once', async () => {
    const m = message({ text: { body: 'link 123456' } })
    await Promise.all([handleIncoming(db, m), handleIncoming(db, m)])
    expect(api.waConfirmLink).toHaveBeenCalledTimes(1)
    expect(replies()).toHaveLength(1)
    expect(data.saveSender).toHaveBeenCalledWith(db, 'wamid.1', expect.objectContaining({ organization_id: 'c' }))
  })
  it('stores a photo under one path', async () => {
    const m = message({ type: 'image', image: { id: 'media', caption: 'damaged' } })
    await Promise.all([handleIncoming(db, m), handleIncoming(db, m)])
    expect(new Set(vi.mocked(data.storeMedia).mock.calls.map(c => c[1])).size).toBe(1)
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ body: 'damaged', media_id: 'media', organization_id: 'c', event: 'message' })
    expect(replies()).toHaveLength(1)
  })
})

describe('where a message goes', () => {
  it('an unknown number is saved without an organization and told how to link', async () => {
    vi.mocked(api.waUserByPhone).mockReturnValue(answer(null))
    await handleIncoming(db, message({ text: { body: 'hello' } }))
    expect(saved[0]).toMatchObject({ event: 'unknown' })
    expect(saved[0].organization_id).toBeUndefined()
    expect(replies()[0]).toMatch(/not linked/)
  })
  it('a reply to an alert goes to the shipment of the alert, a text without an answer', async () => {
    vi.mocked(data.shipmentOfMessage).mockResolvedValue({ shipment_id: 'ship', shipment_step_id: 'step' })
    await handleIncoming(db, message({ text: { body: 'at the gate' }, context: { id: 'alert' } }))
    expect(saved[0]).toMatchObject({ shipment_id: 'ship', shipment_step_id: 'step', context_wa_id: 'alert' })
    expect(replies()).toEqual([])
  })
  it('a help tap is noted on the step and completes nothing', async () => {
    await handleIncoming(db, message({ button: { payload: 'ss:step:help' } }))
    expect(saved[0]).toMatchObject({ event: 'help', shipment_id: 'ship', shipment_step_id: 'step' })
    expect(api.waStepAction).not.toHaveBeenCalled()
  })
  it('a refused step is explained', async () => {
    vi.mocked(api.waStepAction).mockReturnValue(answer({ ok: false, error: 'Not your step' }))
    await handleIncoming(db, DONE)
    expect(replies()[0]).toMatch(/^Not done: Not your step/)
  })
  it('without a shipment, the answer names the open ones', async () => {
    await handleIncoming(db, message({ text: { body: 'hello' } }))
    expect(replies()[0]).toContain('e.g. FIN-1')
  })
})

it('a sender who cannot be looked up now is no stranger: the message comes again', async () => {
  vi.mocked(api.waUserByPhone).mockReturnValue({ data: null, error: { message: 'Connection lost' } } as never)
  await expect(handleIncoming(db, DONE)).rejects.toThrow('Connection lost')
  expect(saved).toEqual([])
  expect(meta.sendText).not.toHaveBeenCalled()
})

it('a message that cannot be saved is not acted on, and the caller hears it', async () => {
  vi.mocked(data.saveIncoming).mockRejectedValue(new Error('wa_messages insert failed (57014)'))
  await expect(handleIncoming(db, DONE)).rejects.toThrow('insert failed')
  expect(api.waStepAction).not.toHaveBeenCalled()
  expect(meta.sendText).not.toHaveBeenCalled()
})
