import type { ReactNode } from 'react'
import { C } from './kit'
import { Typed, Value, Word } from './register'

/** One fact of a record under its name. `typed`: a person wrote it, so it is shown in the language of the reader. */
export const Fact = ({ label, typed, children }: { label: string; typed?: boolean; children: ReactNode }) => (
  <div style={{ fontSize: 13 }}>
    <div style={{ color: C.faint, fontSize: 12 }}>
      <Word>{label}</Word>
    </div>
    {typed ? <Typed>{children}</Typed> : <Value>{children}</Value>}
  </div>
)
