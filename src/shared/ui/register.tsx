// The parts of a page that keeps a register: tabs, a card with a table, and a window that saves one record.
import type { CSSProperties, ReactNode } from 'react'
import { Btn, C, Drawer, mono, Panel, Th } from './kit'
import { ListTable } from './table/ListTable'
import { ScrollBox } from './table/ScrollBox'

export const grid: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
  gap: '12px 16px',
}
export const num: CSSProperties = { textAlign: 'end', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }
export const nowrap: CSSProperties = { whiteSpace: 'nowrap' }

/** A name, a number or an amount: never translated */
export const Value = ({ children }: { children: ReactNode }) => <span translate="no">{children}</span>
/** What a person typed, such as a note or a reason, or what a list says: in the language of the reader (public.text_fields) */
export const Typed = ({ children }: { children: ReactNode }) => <span>{children}</span>
export const Word = ({ children }: { children: string }) => <span>{children}</span>
export const Hint = ({ children }: { children: string }) => (
  <div style={{ color: C.faint, fontSize: 12, lineHeight: 1.6 }}>{children}</div>
)

/** A yes or no with its words beside it */
export const Tick = ({ on, set, children }: { on: boolean; set: (on: boolean) => void; children: string }) => (
  <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: C.sec, fontSize: 13, marginTop: 8 }}>
    <input type="checkbox" checked={on} onChange={e => set(e.target.checked)} />
    <span>{children}</span>
  </label>
)

type TableProps = { heads: string[]; list?: string; file?: string; ownFile?: boolean; children: ReactNode }
/**
 * With `list`, the name of the list, people can search and order it, turn its pages, keep views of it and take it as a file.
 * `ownFile`: the card has a DOWNLOAD of its own; then the file of the list is offered only where there is something to search.
 */
export function Table({ heads, list, file, ownFile, children }: TableProps) {
  if (list)
    return (
      <ListTable heads={heads} list={list} file={file} ownFile={ownFile}>
        {children}
      </ListTable>
    )
  return (
    <ScrollBox>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {heads.map((h, i) => (
              <Th key={h || i}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </ScrollBox>
  )
}

/** A card that is always open: the tab above it was chosen to see what is in it */
export function Card({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <Panel>
      <div>
        <div
          style={{
            ...{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
            ...{ padding: '10px 16px', borderBottom: `1px solid ${C.border}`, background: C.bg },
          }}
        >
          <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>{title}</span>
          {right}
        </div>
        {children}
      </div>
    </Panel>
  )
}

/** The tabs of the page; the open one is underlined */
export function Tabs<T extends string>({ tabs, at, go }: { tabs: [T, string][]; at: T; go: (tab: T) => void }) {
  return (
    <div
      className="byk-tabs"
      style={{ display: 'flex', gap: 4, flexWrap: 'wrap', borderBottom: `1px solid ${C.border}`, marginBottom: 14 }}
    >
      {tabs.map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={at === key}
          onClick={() => go(key)}
          style={{
            background: 'none',
            border: 'none',
            borderBottom: `2px solid ${at === key ? C.orange : 'transparent'}`,
            padding: '8px 12px',
            color: at === key ? C.text : C.muted,
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

/** A window with CANCEL and SAVE. Without save it only shows. */
export function RecordWindow({
  kicker,
  title,
  busy,
  close,
  save,
  extra,
  children,
}: {
  kicker: string
  title: string
  busy: boolean
  close: () => void
  save?: () => void
  extra?: ReactNode
  children: ReactNode
}) {
  return (
    <Drawer
      open
      onClose={close}
      kicker={kicker}
      title={title}
      footer={
        <>
          {extra}
          <Btn variant="ghost" onClick={close} disabled={busy}>
            {save ? 'CANCEL' : 'CLOSE'}
          </Btn>
          {save && (
            <Btn onClick={save} disabled={busy}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          )}
        </>
      }
    >
      {children}
    </Drawer>
  )
}
