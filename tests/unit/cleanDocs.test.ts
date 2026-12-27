// @vitest-environment node
// The Documentation page is first drawn on the server, where no browser can clean the text of a document.
import { expect, test } from 'vitest'
import { cleanHtml } from '@/features/documents/components/DocsLibraryParts'

test('without a browser no text that was not cleaned comes out', () => {
  expect(typeof window).toBe('undefined')
  expect(cleanHtml('<p>Hello</p><script>steal()</script>')).toBe('')
})
