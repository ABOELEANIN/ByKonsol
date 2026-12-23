import { expect, it } from 'vitest'
import { inOrder } from '@/shared/lib/inOrder'

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

it('a quick second change waits for a slow first one, other things do not wait', async () => {
  const saved: string[] = []
  const change = (what: string, ms: number) => () => wait(ms).then(() => saved.push(what))
  await Promise.all([
    inOrder('folder', change('open', 30)),
    inOrder('folder', change('closed', 0)),
    inOrder('box', change('moved', 5)),
  ])
  expect(saved).toEqual(['moved', 'open', 'closed'])
})
it('a failed change does not hold up the next one', async () => {
  const lost = inOrder('folder', () => Promise.reject(new Error('no connection')))
  const next = inOrder('folder', async () => 'saved')
  await expect(lost).rejects.toThrow('no connection')
  expect(await next).toBe('saved')
})
