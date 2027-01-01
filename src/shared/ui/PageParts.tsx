import Link from '@/shared/lib/nav'

const font = "'Poppins',sans-serif"
const small = { fontFamily: font, fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' }

/** Where this page is: the pages above it as links, then its own name in the colour of the module */
export const Crumbs = ({
  above,
  here,
  color,
}: {
  above: [href: string, name: string][]
  here: string
  color: string
}) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20, ...small }}>
    {above.map(([href, name], i) => (
      <span key={href} style={{ display: 'contents' }}>
        <Link href={href} style={{ color: i ? 'var(--byk-sub)' : 'var(--byk-dim)', textDecoration: 'none' }}>
          {name}
        </Link>
        <span>/</span>
      </span>
    ))}
    <span style={{ color }}>{here}</span>
  </div>
)

/** The name of a page and one line under it */
type NameProps = { children: string; sub: React.ReactNode; icon?: React.ReactNode }
export const PageName = ({ children, sub, icon }: NameProps) => (
  <div>
    <h1
      style={{
        margin: '0 0 4px',
        fontFamily: font,
        fontWeight: 700,
        fontSize: 20,
        color: 'var(--byk-text)',
        letterSpacing: '0.01em',
      }}
    >
      {icon} {children}
    </h1>
    <div style={small}>{sub}</div>
  </div>
)

type ListProps = { head: string[]; none: string; empty: boolean; children: React.ReactNode }
/** A list on a card: its column heads and rows, or one line when there is nothing in it */
export const ListCard = ({ head, none, empty, children }: ListProps) => (
  <div
    style={{
      background: 'var(--byk-surface)',
      border: '1px solid var(--byk-border)',
      borderRadius: 10,
      overflow: 'hidden',
    }}
  >
    {empty ? (
      <div style={{ ...small, padding: '48px 24px', textAlign: 'center', fontSize: 13 }}>{none}</div>
    ) : (
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ borderBottom: '1px solid var(--byk-border)', background: 'var(--byk-bg)' }}>
            {head.map(h => (
              <th key={h} style={{ ...small, padding: '10px 14px', textAlign: 'start', fontWeight: 400 }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    )}
  </div>
)
