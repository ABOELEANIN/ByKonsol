// @vitest-environment jsdom
// The view level on My MAP: km over the globe, the measure of the model in a close-up.
import { expect, it } from 'vitest'
import { ViewLevel } from '@/features/my-map/components/controls/ViewLevel'
import { showCloseUpLevel, showGlobeLevel } from '@/features/my-map/lib/viewLevel'
import { partOf } from './support/part'

it('follows the view, each kind with its own number', async () => {
  showGlobeLevel(1_000_300)
  const page = await partOf(ViewLevel, { closeUp: false })
  const shown = () => page.at.querySelector('b')?.textContent
  expect(page.text()).toContain('View level')
  expect(shown()).toBe('1,000 km')
  for (const [metres, text] of [
    [1500, '1.5 km'],
    [200_400, '200 km'],
    [15_234_567, '15,200 km'],
  ] as const) {
    showGlobeLevel(metres)
    expect(shown()).toBe(text)
  }
  showCloseUpLevel(7)
  expect(shown()).toBe('15,200 km')
  await page.show({ closeUp: true })
  expect(shown()).toBe('7')
  showCloseUpLevel(3)
  expect(shown()).toBe('3')
  await page.leave()
  showCloseUpLevel(4.44) // nothing is on the page any more
})
