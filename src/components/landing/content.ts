// Content of the public landing page. Everything the Super Admin can change lives here.

export interface Link {
  label: string
  href: string
}

interface ModuleItem {
  id: string
  code: string
  name: string
  desc: string
  color: string
  features: string[]
}
interface ZoneItem {
  id: string
  code: string
  name: string
  color: string
}
interface FeatureItem {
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
/** The call-to-action section. */
export type CtaSection = Extract<Section, { type: 'cta' }>
/** Every field any section can have, for editor code that sets fields on the section it is showing. */
export type EditableSection = SectionBase & {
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
}

export const ICONS = {
  layers: '<path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  pulse: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  users:
    '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  database:
    '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
  truck:
    '<rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
  ship: '<path d="M2 20c2 1 4 1 6 0s4-1 6 0 4 1 6 0"/><path d="M4 18l-1-5h18l-1 5"/><path d="M12 13V3l5 4h-5"/>',
  globe:
    '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
  box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
} as const
export type IconName = keyof typeof ICONS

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

const demo = 'mailto:ahmed@bykonsol.com?subject=ByKONSOL%20demo%20request'

export const DEFAULT_CONTENT: LandingContent = {
  v: 1,
  theme: { bg: '#06080D', a1: '#38BDF8', a2: '#6366F1', a3: '#A855F7' },
  brand: { name: 'KONSOL', tagline: 'Logistics Orchestration' },
  tab: { title: 'ByKONSOL', icon: '' },
  contact: { email: 'ahmed@bykonsol.com' },
  nav: { login: { label: 'Log In', href: '/login' }, cta: { label: 'Request Demo', href: demo } },
  hero: {
    eyebrow: 'B2B SaaS · OMS/WMS · Supply Chain',
    title1: 'LOGISTICS',
    title2: 'ORCHESTRATION',
    sub: 'End-to-end fulfilment console for logistics managers, fulfilment ops, and supply chain leads. FIN · FOU · LIN · LOU · CDZ — all in one platform.',
    primary: { label: 'Get Started', href: '/login' },
    secondary: { label: 'Explore Modules', href: '#modules' },
  },
  sections: [
    {
      id: 'modules',
      type: 'modules',
      show: true,
      navLabel: 'Modules',
      label: 'Core Modules',
      title: 'Four Flows. One Console.',
      items: [
        {
          id: 'm1',
          code: 'FOU · FOREIGN OUTBOUND',
          name: 'Foreign Outbound',
          color: '#38BDF8',
          desc: 'Manage and track all outbound shipments to international destinations — from customs clearance to last-mile delivery confirmation.',
          features: [
            'Export documentation & customs filing',
            'LSP integration & booking',
            'Real-time shipment tracking',
            'Duty drawback management',
          ],
        },
        {
          id: 'm2',
          code: 'FIN · FOREIGN INBOUND',
          name: 'Foreign Inbound',
          color: '#A855F7',
          desc: 'Coordinate all incoming international shipments — purchase orders, supplier management, port clearance, and inland delivery to your FC.',
          features: [
            'PO & supplier portal',
            'Import customs clearance',
            'Demurrage & detention alerts',
            'Goods receipt & GRN',
          ],
        },
        {
          id: 'm3',
          code: 'LOU · LOCAL OUTBOUND',
          name: 'Local Outbound',
          color: '#22C55E',
          desc: 'Streamline domestic order fulfilment — from warehouse pick-and-pack to local carrier handoff and proof of delivery.',
          features: [
            'Order management & prioritisation',
            'Local LSP dispatch',
            'Returns & RMA handling',
            'POD capture & KPIs',
          ],
        },
        {
          id: 'm4',
          code: 'LIN · LOCAL INBOUND',
          name: 'Local Inbound',
          color: '#F97316',
          desc: 'Control local supplier inflows — domestic procurement, local transport coordination, and seamless warehouse receiving.',
          features: [
            'Local supplier management',
            'Delivery scheduling',
            'Quality inspection gates',
            'Inventory posting & WMS sync',
          ],
        },
      ],
    },
    {
      id: 'cdz',
      type: 'zones',
      show: true,
      navLabel: 'CDZ',
      label: 'Special Zones',
      title: 'Customs & Free Zone Intelligence',
      sub: 'Dedicated sub-modules for each customs and free zone regime — with the exact regulatory logic, declarations, and reporting each zone demands.',
      items: [
        { id: 'z1', code: 'TAD', name: 'Customs Direct', color: '#FBBF24' },
        { id: 'z2', code: 'DRW', name: 'Duty Drawback', color: '#60A5FA' },
        { id: 'z3', code: 'FZN', name: 'Free Zone', color: '#34D399' },
        { id: 'z4', code: 'SCZ', name: 'Special Customs Zone', color: '#C084FC' },
        { id: 'z5', code: 'EDF', name: 'Export Subsidy', color: '#FB7185' },
      ],
    },
    {
      id: 'platform',
      type: 'features',
      show: true,
      navLabel: 'Platform',
      label: 'Platform',
      title: 'Built for Precision at Scale',
      items: [
        {
          id: 'f1',
          icon: 'layers',
          color: '#38BDF8',
          title: 'LSP Integration Hub',
          text: 'Pre-built connectors for all approved Logistics Service Providers. Rate cards, booking, tracking, and invoice reconciliation — automated.',
        },
        {
          id: 'f2',
          icon: 'grid',
          color: '#A855F7',
          title: 'Unified Data Model',
          text: 'One source of truth across Purchasing, Sales, Planning, and Logistics. Shipment IDs, cost codes, and statuses align across every department.',
        },
        {
          id: 'f3',
          icon: 'pulse',
          color: '#22C55E',
          title: 'Live Operations Dashboard',
          text: 'Real-time visibility across all active shipments, exception alerts, cost-to-budget variance, and KPI tracking — module by module.',
        },
        {
          id: 'f4',
          icon: 'clock',
          color: '#38BDF8',
          title: 'Customs Compliance Engine',
          text: 'Automated HS code lookup, duty calculation, and declaration generation. Stay compliant across TAD, DRW, FZN, SCZ, and EDF regimes.',
        },
        {
          id: 'f5',
          icon: 'users',
          color: '#A855F7',
          title: 'Role-Based Access',
          text: 'Granular RBAC across all modules. Purchasing, Sales, Logistics, and Finance each see exactly what they need — nothing more.',
        },
        {
          id: 'f6',
          icon: 'database',
          color: '#22C55E',
          title: 'Master Data Registry',
          text: 'Centralised database of external organizations — LSPs, suppliers, customers, ports, and customs authorities. One place to govern, one place to trust.',
        },
      ],
    },
    {
      id: 'cta',
      type: 'cta',
      show: true,
      navLabel: '',
      title: 'Ready to Orchestrate?',
      sub: 'Join logistics teams running FIN · FOU · LIN · LOU on a single console.',
      primary: { label: 'Request a Demo', href: demo },
      secondary: { label: 'Log In', href: '/login' },
    },
  ],
  footer: { note: 'ByKONSOL · 2026 · Confidential' },
}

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
  const raw = input as Partial<LandingContent> & { sections: LandingContent['sections'] }
  const d = DEFAULT_CONTENT
  return {
    v: 1,
    theme: { ...d.theme, ...(raw.theme || {}) },
    brand: { ...d.brand, ...(raw.brand || {}) },
    tab: { ...d.tab, ...(raw.tab || {}) },
    contact: { ...d.contact, ...(raw.contact || {}) },
    nav: { login: { ...d.nav.login, ...(raw.nav?.login || {}) }, cta: { ...d.nav.cta, ...(raw.nav?.cta || {}) } },
    hero: {
      ...d.hero,
      ...(raw.hero || {}),
      primary: { ...d.hero.primary, ...(raw.hero?.primary || {}) },
      secondary: { ...d.hero.secondary, ...(raw.hero?.secondary || {}) },
    },
    sections: raw.sections.filter(s => s && ['modules', 'zones', 'features', 'cta'].includes(s.type)),
    footer: { ...d.footer, ...(raw.footer || {}) },
  }
}
