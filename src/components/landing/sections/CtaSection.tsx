import { useState } from 'react'
import type { Link, SectionOf } from '../content'
import { A, clone } from '../LandingParts'
import { Field } from './Field'
import type { SectionProps } from './sectionProps'

type Cta = SectionOf<'cta'>

/** The address of a demo e-mail with the chosen topic in its text; any other button stays as it is */
function withTopic(link: Link, topic: string): Link {
  if (!topic || !link.href.startsWith('mailto:')) return link
  const text = encodeURIComponent(`Please arrange a MyLogistics demo focused on: ${topic}.`)
  return { ...link, href: `${link.href}${link.href.includes('?') ? '&' : '?'}body=${text}` }
}

/** The closing words with two buttons. A visitor picks what the demo should show. */
export function CtaSection({ s, si, editor, topics }: SectionProps<Cta> & { topics: string[] }) {
  const [topic, setTopic] = useState(0)
  const button = (which: 'primary' | 'secondary') => ({
    link: editor.edit ? s[which] : withTopic(s[which], topic ? topics[topic] : ''),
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
      <label className="topic">
        Demo focus
        <select value={topic} onChange={e => setTopic(Number(e.target.value))}>
          {topics.map((text, i) => (
            <option key={text} value={i}>
              {text}
            </option>
          ))}
        </select>
      </label>
      <div className="cta-actions">
        <A className="btn-ghost" {...button('primary')} />
        <A className="btn-primary" {...button('secondary')} />
      </div>
    </>
  )
}
