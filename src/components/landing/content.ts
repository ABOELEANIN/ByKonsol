// Content of the public landing page. Everything the Super Admin can change lives here.

import type { WEBSITE_ICONS } from '@/shared/ui/iconMap'
import { DEFAULT_CONTENT } from './defaultContent'
import { preview } from './preview'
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
  /** 6 = the texts of the V6 preview were put in; from then on what the owner deletes stays deleted */
  previewRevision?: number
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

/** The saved fields over the default ones */
const over = <T extends object>(standard: T, saved: Partial<T> | undefined): T => ({ ...standard, ...saved })
const SECTIONS = ['modules', 'zones', 'features', 'cta']

const previous = preview.previous

/** A page saved before the V6 preview: the texts that came with the app are replaced once, the owner's own words stay. */
function withPreview(section: Section): Section {
  if (section.type === 'features' && section.id === 'platform') {
    return {
      ...section,
      items: section.items.map(item =>
        item.id === 'f4' && item.text === previous.feature ? { ...item, text: preview.platform } : item,
      ),
    }
  }
  if (section.type !== 'zones' || section.id !== 'cdz') return section
  const items = section.items.map(item => {
    const updated = preview.items.find(a => a.code === item.code)
    const old = previous.items.find(a => a.code === item.code)
    return updated && (!item.example || item.example === old?.example) ? { ...item, example: updated.example } : item
  })
  const added = preview.items.filter(
    a => !previous.items.some(p => a.code === p.code) && !items.some(item => item.code === a.code || item.id === a.id),
  )
  return {
    ...section,
    items: [...items, ...added],
    label: section.label === previous.label ? preview.label : section.label,
    title: section.title === previous.title ? preview.title : section.title,
    sub: section.sub === previous.sub ? preview.sub : section.sub,
  }
}

/** Saved content merged over the defaults, so older saves keep working after new fields are added */
export function normalize(input: unknown): LandingContent {
  const saved = input as (Partial<LandingContent> & { sections?: unknown }) | null | undefined
  if (!Array.isArray(saved?.sections)) return DEFAULT_CONTENT
  const page = saved as Partial<LandingContent> & { sections: LandingContent['sections'] }
  // a page saved before the design of December 2026 has no extras
  const raw = page.extras ? page : upgraded(page)
  const d = DEFAULT_CONTENT
  const { nav, hero } = raw
  const migrate = page.previewRevision !== 6
  const extras = over(d.extras, raw.extras)
  if (migrate && !extras.topics.includes(preview.topic)) extras.topics = [...extras.topics, preview.topic]
  return {
    v: 1,
    previewRevision: 6,
    theme: over(d.theme, raw.theme),
    brand: over(d.brand, raw.brand),
    tab: over(d.tab, raw.tab),
    contact: over(d.contact, raw.contact),
    nav: { login: over(d.nav.login, nav?.login), cta: over(d.nav.cta, nav?.cta) },
    hero: {
      ...over(d.hero, hero),
      primary: over(d.hero.primary, hero?.primary),
      secondary: over(d.hero.secondary, hero?.secondary),
    },
    sections: raw.sections.filter(s => s && SECTIONS.includes(s.type)).map(s => (migrate ? withPreview(s) : s)),
    footer: over(d.footer, raw.footer),
    extras,
  }
}
