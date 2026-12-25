import type { CSSProperties, ReactNode } from 'react'
import { C } from './kit'
import type { useListKeys } from './useListKeys'

type Props<T> = {
  /** From useListKeys: which line the arrows are on */
  keys: ReturnType<typeof useListKeys<T>>
  list: T[]
  keyOf: (line: T) => string
  pick: (line: T) => void
  render: (line: T) => ReactNode
  style: CSSProperties
  lineStyle?: CSSProperties
}

/** The lines under a field that looks something up; the arrows and the mouse choose one */
export function PickList<T>({ keys, list, keyOf, pick, render, style, lineStyle }: Props<T>) {
  if (list.length === 0) return null
  return (
    <div
      id={keys.id}
      role="listbox"
      style={{
        position: 'absolute',
        zIndex: 30,
        top: '100%',
        insetInlineStart: 0,
        maxHeight: 260,
        overflowY: 'auto',
        border: `1px solid ${C.border}`,
        borderRadius: 6,
        ...style,
      }}
    >
      {list.map((line, i) => (
        <div
          key={keyOf(line)}
          id={`${keys.id}-${i}`}
          role="option"
          aria-selected={i === keys.on}
          ref={i === keys.on ? el => el?.scrollIntoView({ block: 'nearest' }) : undefined}
          onMouseDown={() => pick(line)}
          style={{
            padding: '6px 10px',
            cursor: 'pointer',
            background: i === keys.on ? `${C.blue}18` : undefined,
            borderBottom: `1px solid ${C.border}`,
            ...lineStyle,
          }}
        >
          {render(line)}
        </div>
      ))}
    </div>
  )
}
