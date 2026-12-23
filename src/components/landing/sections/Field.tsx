import type { ComponentProps } from 'react'
import { T, type EditApi } from '../LandingParts'

/** The page editor for one part of the page; `set` changes a copy of that part */
export type Editor<X> = { edit?: EditApi | null; set: (change: (part: X) => void) => void }

type TextKey<X> = { [K in keyof X]-?: X[K] extends string ? K : never }[keyof X]
type Props<X> = Omit<ComponentProps<typeof T>, 'v' | 'on' | 'edit'> & { of: X; name: TextKey<X>; editor: Editor<X> }

/** One text of a part of the page, changed in place while the page is edited */
export function Field<X>({ of, name, editor, ...look }: Props<X>) {
  const put = (text: string) =>
    editor.set(part => {
      part[name] = text as X[TextKey<X>]
    })
  return <T {...look} v={of[name] as string} edit={editor.edit} on={put} />
}

/** The same editor for one card of a section */
export const cardEditor = <I,>(editor: Editor<{ items: I[] }>, i: number): Editor<I> => ({
  edit: editor.edit,
  set: change => editor.set(section => change(section.items[i])),
})
