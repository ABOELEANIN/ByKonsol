'use client'
import type { LandingContent } from './content'
import type { Props } from './ExtraParts'
import { preview } from './preview'
import { cardEditor, Field, type Editor } from './sections/Field'

type Prices = LandingContent['extras']['pricing']
type Module = { code: string; name: string }

const FREE: Module[] = [
  { code: 'FIN', name: 'Foreign Inbound' },
  { code: 'FOU', name: 'Foreign Outbound' },
  { code: 'LIN', name: 'Local Inbound' },
  { code: 'LOU', name: 'Local Outbound' },
]
const PAID: Module[] = [{ code: 'CST', name: 'Customs' }, ...preview.items]

const Modules = ({ list }: { list: Module[] }) => (
  <ul className="price-modules">
    {list.map(m => (
      <li key={m.code}>
        <b translate="no">{m.code}</b> <span>{m.name}</span>
      </li>
    ))}
  </ul>
)

/** What is always free and what is paid, side by side */
export function Pricing({ x, edit, up }: Props) {
  const p = x.pricing
  const at = <X,>(pick: (p: Prices) => X): { of: X; editor: Editor<X> } => ({
    of: pick(p),
    editor: { edit, set: change => up(n => change(pick(n.extras.pricing))) },
  })
  const all = at(o => o)
  const free = at(o => o.free)
  const paid = at(o => o.paid)
  const fees: Editor<{ items: Prices['paid']['fees'] }> = {
    edit,
    set: change => up(n => change({ items: n.extras.pricing.paid.fees })),
  }
  return (
    <section className="pricing lv-sec" id="pricing">
      <Field as="p" className="section-label" hint="Section label" name="label" {...all} />
      <Field as="h2" className="section-title" hint="Section title" name="title" {...all} />
      <Field as="p" className="raas" hint="Section introduction" name="raas" {...all} />
      <Field as="p" className="raas-text" multiline hint="Section introduction" name="intro" {...all} />
      <div className="prices">
        <article className="price-card free">
          <Field as="h3" hint="Card title" name="name" {...free} />
          <p className="price">
            <Field hint="Price" name="price" {...free} />
          </p>
          <Field as="p" multiline hint="Card text" name="text" {...free} />
          <Modules list={FREE} />
          <Field as="p" className="price-note" multiline hint="Note" name="note" {...free} />
        </article>
        <article className="price-card">
          <Field as="h3" hint="Card title" name="name" {...paid} />
          <p className="price">
            <bdi dir="ltr">
              <Field hint="Price" name="price" {...paid} />
            </bdi>{' '}
            <small>
              <Field hint="Period" name="per" {...paid} />
            </small>
          </p>
          <Field as="p" multiline hint="Card text" name="text" {...paid} />
          <Field as="p" className="price-more" hint="Text" name="more" {...paid} />
          <ul className="price-fees">
            {p.paid.fees.map((fee, i) => {
              const one = { of: fee, editor: cardEditor(fees, i) }
              return (
                <li key={i}>
                  <bdi dir="ltr">
                    <Field hint="Price" name="amount" {...one} />
                  </bdi>
                  <Field hint="Text" name="text" {...one} />
                </li>
              )
            })}
          </ul>
          <Modules list={PAID} />
          <Field as="p" className="price-note" multiline hint="Note" name="note" {...paid} />
        </article>
      </div>
    </section>
  )
}
