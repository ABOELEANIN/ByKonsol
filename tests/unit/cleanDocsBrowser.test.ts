// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { cleanHtml } from '@/features/documents/components/DocsLibraryParts'

test('in the browser the text stays and what could run goes', () => {
  expect(cleanHtml('<p>Hello</p><script>steal()</script><img src="x" onerror="steal()">')).toBe(
    '<p>Hello</p><img src="x">',
  )
  expect(cleanHtml(undefined)).toBe('')
})
