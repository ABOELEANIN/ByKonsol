// A page that was saved with the first design: its first texts are replaced by the new ones, every text the owner changed stays.
import type { LandingContent, Section } from './content'
import { DEFAULT_CONTENT } from './defaultContent'

type Saved = Partial<LandingContent> & { sections: Section[] }

const DEDICATED =
  'Dedicated sub-modules for each customs and free zone regime — with the exact regulatory logic, declarations, and reporting each zone demands.'
/** The texts of the first design, as they came with the app and as they were published */
const FIRST = new Set([
  ...['LOGISTICS', 'ORCHESTRATION', 'B2B SAAS · OMS/LMS · SUPPLY CHAIN', 'B2B SaaS · OMS/WMS · Supply Chain'],
  'End-to-end Console for\nLogistics Managers\nFIN · FOU · LIN · LOU · CDZ\nAll in one platform!',
  'End-to-end fulfilment console for logistics managers, fulfilment ops, and supply chain leads. FIN · FOU · LIN · LOU · CDZ — all in one platform.',
  ...['Get Started', 'Explore Modules', 'Log In', 'Modules', 'Shipping Managment', 'CDZ', 'Clearance Managment'],
  ...['Platform Capability', 'Four Flows. One Console.', 'Customs Intelligence!', 'Customs & Free Zone Intelligence'],
  ...['Built for Precision at Scale', 'Ready to Orchestrate?', DEDICATED],
  'Join logistics teams running FIN · FOU · LIN · LOU on a single console.',
  'ByKONSOL · 2026 · Confidential',
])

/** The new text for each text of the first design, field by field; buttons are taken over whole */
function renewed<X extends object>(saved: X, next: Partial<X>): X {
  const out = { ...saved }
  for (const key of Object.keys(next) as (keyof X)[]) {
    const old = saved[key] as unknown
    const text = typeof old === 'string' ? old : (old as { label?: unknown } | null)?.label
    if (typeof text === 'string' && FIRST.has(text)) out[key] = next[key] as X[keyof X]
  }
  return out
}

/** Cards get the example that belongs to their code */
function withExamples(section: Section, next: Section): Section {
  if (section.type === 'modules' && next.type === 'modules')
    return {
      ...section,
      items: section.items.map(m => ({ ...m, example: next.items.find(n => n.code === m.code)?.example })),
    }
  if (section.type === 'zones' && next.type === 'zones')
    return {
      ...section,
      items: section.items.map(z => ({ ...z, example: next.items.find(n => n.code === z.code)?.example })),
    }
  return section
}

export function upgraded(saved: Saved): Saved {
  const d = DEFAULT_CONTENT
  return {
    ...saved,
    ...(saved.hero && { hero: renewed(saved.hero, d.hero) }),
    ...(saved.footer && { footer: renewed(saved.footer, d.footer) }),
    sections: saved.sections.map(s => {
      const next = d.sections.find(n => n.id === s?.id && n.type === s.type)
      return next ? withExamples(renewed(s, next), next) : s
    }),
  }
}
