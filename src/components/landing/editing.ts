// What a visitor's page needs of the editor. It stands apart from content.ts, which brings all texts of the page with it.
import type { FeatureItem, Link, ModuleItem, Section, SectionBase, ZoneItem } from './content'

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
