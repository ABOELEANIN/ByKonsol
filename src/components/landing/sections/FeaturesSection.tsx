import { AppIcon } from '@/shared/ui/PageIcon'
import { WEBSITE_ICONS } from '@/shared/ui/toolIcons'
import type { FeatureItem, IconName, SectionOf } from '../content'
import { newId } from '../editing'
import { ItemTools } from '../LandingParts'
import { cardEditor, Field, type Editor } from './Field'
import type { SectionProps } from './sectionProps'

const ICONS = Object.keys(WEBSITE_ICONS) as IconName[]

const IconChoice = ({ f, editor }: { f: FeatureItem; editor: Editor<FeatureItem> }) => (
  <select
    aria-label="Icon"
    value={f.icon}
    onChange={e => {
      const v = e.target.value as IconName
      editor.set(x => {
        x.icon = v
      })
    }}
  >
    {ICONS.map(k => (
      <option key={k} value={k}>
        {k}
      </option>
    ))}
  </select>
)

/** Cards with an icon, a title and a text */
export function FeaturesSection({ s, si, editor, accent }: SectionProps<SectionOf<'features'>>) {
  const { edit, set } = editor
  const add = () =>
    set(x => {
      const text = 'Explain the benefit in a sentence or two.'
      x.items.push({ id: newId('f'), icon: 'box', color: accent, title: 'New feature', text })
    })
  return (
    <>
      <Field as="p" className="section-label" hint="Section label" of={s} name="label" editor={editor} />
      <Field as="h2" className="section-title" hint="Section title" of={s} name="title" editor={editor} />
      <div className="features-grid">
        {s.items.map((f, i) => {
          const card = { of: f, editor: cardEditor(editor, i) }
          const tools = {
            si,
            idx: i,
            count: s.items.length,
            color: f.color,
            extra: <IconChoice f={f} editor={card.editor} />,
          }
          return (
            <article key={f.id} className="feature-card">
              {edit && <ItemTools edit={edit} {...tools} onRemoveLabel="Remove card" />}
              <div className="feature-icon" style={{ background: `${f.color}1f` }}>
                <AppIcon name={WEBSITE_ICONS[f.icon] || 'operations'} size={34} on="dark" />
              </div>
              <Field as="h3" className="feature-title" hint="Card title" name="title" {...card} />
              <Field as="p" className="feature-text" multiline hint="Card text" name="text" {...card} />
            </article>
          )
        })}
        {edit && (
          <button type="button" className="lv-add-card" onClick={add}>
            + Add card
          </button>
        )}
      </div>
    </>
  )
}
