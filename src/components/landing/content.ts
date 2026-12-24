// Content of the public landing page. Everything the Super Admin can change lives here.

import type { WEBSITE_ICONS } from '@/shared/ui/iconMap'
import { DEFAULT_CONTENT } from './defaultContent'
import { upgraded } from './upgrade'

export { DEFAULT_CONTENT }
export interface Link {
  label: string
  href: string
}

/** A shipment of this kind as an example: what happens, and its steps */
interface ModuleExample {
  label: string
  scene: string
  steps: { name: string; text: string }[]
}
export interface ModuleItem {
  id: string
  code: string
  name: string
  desc: string
  color: string
  features: string[]
  example?: ModuleExample
}
interface ZoneItem {
  id: string
  code: string
  name: string
  color: string
  example?: string
}
export interface FeatureItem {
  id: string
  icon: IconName
  title: string
  text: string
  color: string
}

interface SectionBase {
  id: string
  show: boolean
  navLabel: string
}
export type Section =
  | (SectionBase & { type: 'modules'; label: string; title: string; items: ModuleItem[] })
  | (SectionBase & { type: 'zones'; label: string; title: string; sub: string; items: ZoneItem[] })
  | (SectionBase & { type: 'features'; label: string; title: string; items: FeatureItem[] })
  | (SectionBase & { type: 'cta'; title: string; sub: string; primary: Link; secondary: Link })
export type SectionType = Section['type']
/** A section of one type */
export type SectionOf<K extends SectionType> = Extract<Section, { type: K }>
/** Every field any section can have, for editor code that sets fields on the section it is showing. */
type EditableSection = SectionBase & {
  label: string
  title: string
  sub: string
  items: (Partial<ModuleItem & ZoneItem & FeatureItem> & { id: string })[]
  primary: Link
  secondary: Link
}

/** The section as the editor sees it. The editor shows only the fields of the section's own type, so no other field is read. */
export const editable = (section: Section) =>
  // eslint-disable-next-line local/no-double-assertion -- the four section types share no common shape with the merged one
  section as unknown as EditableSection

/** The parts between the sections: the sample workspace, the cost example, the questions and the demo topics */
interface Extras {
  studio: { label: string; title: string; intro: string; local: string }
  cost: { label: string; title: string; intro: string }
  faq: { title: string; items: { q: string; a: string }[] }
  topics: string[]
}

export interface LandingContent {
  v: 1
  theme: { bg: string; a1: string; a2: string; a3: string }
  brand: { name: string; tagline: string }
  /** Browser tab: the words and the small picture every page shows in the tab. icon is an image data URL; empty = the ByK mark */
  tab: { title: string; icon: string }
  contact: { email: string }
  nav: { login: Link; cta: Link }
  hero: { eyebrow: string; title1: string; title2: string; sub: string; primary: Link; secondary: Link }
  sections: Section[]
  footer: { note: string }
  extras: Extras
}

export type IconName = keyof typeof WEBSITE_ICONS

export const SWATCHES = [
  '#38BDF8',
  '#6366F1',
  '#A855F7',
  '#22C55E',
  '#F97316',
  '#FBBF24',
  '#60A5FA',
  '#34D399',
  '#C084FC',
  '#FB7185',
  '#F1F5F9',
]

let n = 0
export const newId = (p = 'x') => `${p}${Date.now().toString(36)}${(n++).toString(36)}`

const demo = DEFAULT_CONTENT.nav.cta.href

/** A fresh section of a given type, for "Add section" */
export function blankSection(type: SectionType): Section {
  const id = newId('s')
  switch (type) {
    case 'modules':
      return {
        id,
        type,
        show: true,
        navLabel: '',
        label: 'New section',
        title: 'Section title',
        items: [
          {
            id: newId('m'),
            code: 'CODE · NAME',
            name: 'Card title',
            desc: 'Describe what this does for the customer.',
            color: '#38BDF8',
            features: ['First point'],
          },
        ],
      }
    case 'zones':
      return {
        id,
        type,
        show: true,
        navLabel: '',
        label: 'New section',
        title: 'Section title',
        sub: 'One or two sentences that introduce this list.',
        items: [{ id: newId('z'), code: 'NEW', name: 'Item name', color: '#38BDF8' }],
      }
    case 'features':
      return {
        id,
        type,
        show: true,
        navLabel: '',
        label: 'New section',
        title: 'Section title',
        items: [
          {
            id: newId('f'),
            icon: 'box',
            color: '#38BDF8',
            title: 'Feature title',
            text: 'Explain the benefit in a sentence or two.',
          },
        ],
      }
    case 'cta':
      return {
        id,
        type,
        show: true,
        navLabel: '',
        title: 'Call to action',
        sub: 'Tell visitors what happens next.',
        primary: { label: 'Log In', href: '/login' },
        secondary: { label: 'Contact us', href: demo },
      }
  }
}

/** Saved content merged over the defaults, so older saves keep working after new fields are added */
export function normalize(input: unknown): LandingContent {
  if (!input || typeof input !== 'object' || !Array.isArray((input as { sections?: unknown }).sections))
    return DEFAULT_CONTENT
  const saved = input as Partial<LandingContent> & { sections: LandingContent['sections'] }
  // a page saved before the design of December 2026 has no extras
  const raw = saved.extras ? saved : upgraded(saved)
  const d = DEFAULT_CONTENT
  return {
    v: 1,
    theme: { ...d.theme, ...raw.theme },
    brand: { ...d.brand, ...raw.brand },
    tab: { ...d.tab, ...raw.tab },
    contact: { ...d.contact, ...raw.contact },
    nav: { login: { ...d.nav.login, ...raw.nav?.login }, cta: { ...d.nav.cta, ...raw.nav?.cta } },
    hero: {
      ...d.hero,
      ...raw.hero,
      primary: { ...d.hero.primary, ...raw.hero?.primary },
      secondary: { ...d.hero.secondary, ...raw.hero?.secondary },
    },
    sections: raw.sections.filter(s => s && ['modules', 'zones', 'features', 'cta'].includes(s.type)),
    footer: { ...d.footer, ...raw.footer },
    extras: { ...d.extras, ...raw.extras },
  }
}
