import { useState } from 'react'
import type { SectionOf } from '../content'
import { newId } from '../editing'
import { ItemTools, T } from '../LandingParts'
import { preview } from '../preview'
import { TradePreview } from '../TradePreview'
import { cardEditor, Field } from './Field'
import type { SectionProps } from './sectionProps'

type Zone = SectionOf<'zones'>['items'][number]

/** What a visitor sees: a search box, and cards that open with an example */
function ZoneFinder({ items }: { items: Zone[] }) {
  const [query, setQuery] = useState('')
  const wanted = query.trim().toLowerCase()
  const found = items.filter(z => `${z.code} ${z.name}`.toLowerCase().includes(wanted))
  return (
    <>
      <div className="finder">
        <label>
          {preview.finder}
          <input
            type="search"
            placeholder={preview.placeholder}
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </label>
        <output aria-live="polite">{`${found.length} / ${items.length}`}</output>
      </div>
      {!found.length && <p className="empty">{preview.empty}</p>}
      <div className="cdz-grid">
        {found.map(z => (
          <details className="cdz-card" key={z.id}>
            <summary>
              <span className="cdz-code" translate="no" style={{ color: z.color }}>
                {z.code}
              </span>
              <span className="cdz-name">{z.name}</span>
            </summary>
            <p>{z.example}</p>
          </details>
        ))}
      </div>
    </>
  )
}

/** Small cards with a code, a name and an example */
export function ZonesSection({ s, si, editor, accent }: SectionProps<SectionOf<'zones'>>) {
  const { edit, set } = editor
  const add = () => set(x => void x.items.push({ id: newId('z'), code: 'NEW', name: 'Item name', color: accent }))
  return (
    <div className="cdz-inner">
      <Field as="p" className="section-label" hint="Section label" of={s} name="label" editor={editor} />
      <Field as="h2" className="section-title" hint="Section title" of={s} name="title" editor={editor} />
      <Field as="p" className="cdz-sub" multiline hint="Section introduction" of={s} name="sub" editor={editor} />
      {s.id === 'cdz' && <TradePreview />}
      {!edit && <ZoneFinder items={s.items} />}
      {edit && (
        <div className="cdz-grid">
          {s.items.map((z, i) => {
            const card = { of: z, editor: cardEditor(editor, i) }
            const tools = { si, idx: i, count: s.items.length, color: z.color }
            return (
              <div key={z.id} className="cdz-card">
                <ItemTools edit={edit} {...tools} onRemoveLabel="Remove item" />
                <Field as="div" className="cdz-code" style={{ color: z.color }} hint="Code" name="code" {...card} />
                <Field as="div" className="cdz-name" hint="Name" name="name" {...card} />
                <T
                  as="p"
                  hint="Example"
                  multiline
                  v={z.example ?? ''}
                  edit={edit}
                  on={v => card.editor.set(x => void (x.example = v))}
                />
              </div>
            )
          })}
          <button type="button" className="lv-add-card" onClick={add}>
            + Add
          </button>
        </div>
      )}
    </div>
  )
}
