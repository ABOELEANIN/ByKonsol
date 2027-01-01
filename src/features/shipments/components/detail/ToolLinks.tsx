import Link from '@/shared/lib/nav'
import { toolHref, type SystemTool } from '@/lib/tools'
import { font } from './look'

type Props = { tools: SystemTool[]; id: string; reference: string | null }

function ToolLink({ t, id, reference }: { t: SystemTool; id: string; reference: string | null }) {
  const ext = t.kind === 'LINK'
  return (
    <Link
      href={toolHref(t, id, reference)}
      target={ext ? '_blank' : undefined}
      rel={ext ? 'noreferrer' : undefined}
      title={t.description || undefined}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        background: `${t.color}10`,
        border: `1px solid ${t.color}33`,
        borderRadius: 7,
        padding: '9px 16px',
        textDecoration: 'none',
        fontFamily: font,
        fontWeight: 700,
        fontSize: 12,
        color: t.color,
        letterSpacing: '0.03em',
      }}
    >
      {t.icon} {t.name.toUpperCase()}
      {ext ? ' ↗' : ''}
    </Link>
  )
}

/** The tools of the System Tools catalogue (Settings › Tools) offered on this shipment. */
export function ToolLinks({ tools, id, reference }: Props) {
  if (!tools.length) return null
  return (
    <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
      {tools.map(t => (
        <ToolLink key={t.id} t={t} id={id} reference={reference} />
      ))}
    </div>
  )
}
