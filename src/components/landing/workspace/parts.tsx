import type { FormEvent, InputHTMLAttributes, ReactNode } from 'react'
import { NAME_LENGTH } from './model'

/** A list to pick from; the value is a code, so a translated page still works */
export function Pick<K extends string>({
  label,
  name,
  options,
  value,
  onPick,
}: {
  label: string
  name?: string
  options: Record<K, string>
  value?: K
  onPick?: (value: K) => void
}) {
  return (
    <label>
      {label}
      <select name={name} value={value} onChange={onPick && (e => onPick(e.target.value as K))}>
        {(Object.keys(options) as K[]).map(k => (
          <option key={k} value={k}>
            {options[k]}
          </option>
        ))}
      </select>
    </label>
  )
}

export const Line = ({ label, ...input }: { label: string } & InputHTMLAttributes<HTMLInputElement>) => (
  <label>
    {label}
    <input maxLength={NAME_LENGTH} required {...input} />
  </label>
)

/** A small form; `onSave` gets the typed texts and answers whether they were taken */
export function SmallForm({
  children,
  save,
  onSave,
}: {
  children: ReactNode
  save: string
  onSave: (typed: (name: string) => string) => boolean
}) {
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    if (onSave(name => String(data.get(name) ?? '').trim())) form.reset()
  }
  return (
    <form className="row" onSubmit={submit}>
      {children}
      <button type="submit" className="solid">
        {save}
      </button>
    </form>
  )
}

export const Heading = ({ title, text }: { title: string; text: string }) => (
  <>
    <h3>{title}</h3>
    <p>{text}</p>
  </>
)
