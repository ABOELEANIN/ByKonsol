import { expect, test } from 'vitest'
import { turnArrows } from '@/infra/i18n/arrows'

test.each([
  ['OPEN →', 'فتح →', 'فتح ←'],
  ['← SHIPMENT', '← الشحنة', '→ الشحنة'],
  ['▸ COLLAPSE ALL', '▸ طي الكل', '◂ طي الكل'],
  // between two Latin words the piece is written from left to right
  ['CNSHA → EGALY', 'CNSHA → EGALY', 'CNSHA → EGALY'],
  ['Google Cloud → OAuth screen', 'Google Cloud → شاشة OAuth', 'Google Cloud ← شاشة OAuth'],
  // the dictionary turned it already
  ['Before → after', 'قبل ← بعد', 'قبل ← بعد'],
  // typed in Arabic: as the person wrote it
  ['التالي ←', 'التالي ←', 'التالي ←'],
  // the arrow alone is no text
  [' → ', ' → ', ' → '],
])('%s in Arabic', (source, shown, turned) => expect(turnArrows(source, shown)).toBe(turned))
