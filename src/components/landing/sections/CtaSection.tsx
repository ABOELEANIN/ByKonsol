import type { Link, SectionOf } from '../content'
import { A, clone } from '../LandingParts'
import { Field } from './Field'
import type { SectionProps } from './sectionProps'

type Cta = SectionOf<'cta'>

/** The closing words with two buttons */
export function CtaSection({ s, si, editor }: SectionProps<Cta>) {
  const button = (which: 'primary' | 'secondary') => ({
    link: s[which],
    edit: editor.edit,
    get: (x: { sections: unknown[] }) => (x.sections[si] as Cta)[which],
    put: <P extends { sections: unknown[] }>(x: P, l: Link) => {
      const n = clone(x)
      ;(n.sections[si] as Cta)[which] = l
      return n
    },
  })
  return (
    <>
      <div className="cta-bg" aria-hidden="true" />
      <Field as="h2" className="cta-title" hint="Closing headline" of={s} name="title" editor={editor} />
      <Field as="p" className="cta-sub" multiline hint="Closing text" of={s} name="sub" editor={editor} />
      <div className="cta-actions">
        <A className="btn-primary" {...button('primary')} />
        <A className="btn-ghost" {...button('secondary')} />
      </div>
    </>
  )
}
