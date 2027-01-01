'use client'
import { useId, useState, type ReactNode } from 'react'
import { useT } from '@/infra/i18n/client'
import { PlusBox } from '@/shared/ui/Collapse'
import { Badge, C, exo } from '@/shared/ui/kit'
import { sizeOf, type Group } from '../../lib/groups'

type Props<T> = { group: Group<T>; card: (item: T) => ReactNode; start: boolean; level?: 2 | 3; wanted?: string }

/** One group: its line, and what is in it when it is opened */
function GroupCard<T>({ group, card, start, level = 2, wanted }: Props<T>) {
  const t = useT()
  const body = useId()
  const [open, setOpen] = useState(start)
  const Heading = `h${level}` as const
  const size = sizeOf(group)
  const missing = group.title === wanted && size > 0
  return (
    <section
      style={{
        border: `1px solid ${missing ? C.amber : C.border}`,
        borderRadius: 10,
        background: level === 2 ? C.surface : C.bg,
      }}
    >
      <Heading style={{ margin: 0 }}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={body}
          onClick={() => setOpen(!open)}
          style={{
            ...{ display: 'flex', gap: 10, alignItems: 'center', width: '100%', minHeight: 44, padding: '10px 14px' },
            ...{ background: 'none', border: 0, cursor: 'pointer', textAlign: 'start', color: C.text },
            ...{ fontFamily: exo, fontSize: level === 2 ? 14 : 13, fontWeight: 700 },
          }}
        >
          <PlusBox open={open} />
          <span style={{ flex: 1, textTransform: 'uppercase' }}>
            {[group.code, group.title && t(group.title)].filter(Boolean).join('-')}
          </span>
          <Badge color={missing ? C.amber : C.blue}>{size}</Badge>
        </button>
      </Heading>
      <div id={body} hidden={!open} style={{ padding: '0 14px 14px' }}>
        {open && <Inside group={group} card={card} start={start} />}
      </div>
    </section>
  )
}

function Inside<T>({ group, card, start }: Props<T>) {
  const t = useT()
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {group.hint && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.muted, maxWidth: 820 }}>{t(group.hint)}</div>
      )}
      {group.inner?.map(g => (
        <GroupCard key={g.code ?? g.title} group={g} card={card} start={start} level={3} />
      ))}
      {!!group.items?.length && (
        <ul
          className="byk-kpi"
          style={{
            ...{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12 },
            gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
          }}
        >
          {group.items.map(card)}
        </ul>
      )}
    </div>
  )
}

/** All groups, closed at first like every card (docs/adr/0066); what a search finds is shown open. */
export function Groups<T>({
  groups,
  card,
  searching,
  wanted,
}: {
  groups: Group<T>[]
  card: (item: T) => ReactNode
  searching: boolean
  /** The title of the group of what is still missing */
  wanted?: string
}) {
  const t = useT()
  if (!groups.length) return <div style={{ fontFamily: exo, fontSize: 13, color: C.muted }}>{t('Nothing found.')}</div>
  return (
    <div key={searching ? 'found' : 'all'} style={{ display: 'grid', gap: 10 }}>
      {groups.map(g => (
        <GroupCard key={g.title} group={g} card={card} start={searching} wanted={wanted} />
      ))}
    </div>
  )
}
