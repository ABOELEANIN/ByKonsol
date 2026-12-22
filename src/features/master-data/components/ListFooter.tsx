import { Btn, C, mono } from '@/shared/ui/kit'

const linkStyle = { color: C.sec, textDecoration: 'underline' } as const

/** Under a Master Data list: the credit its data source asks for (UN/LOCODE positions are from OpenStreetMap, ODbL) and the pager. */
export default function ListFooter({
  code,
  offset,
  total,
  page,
  setOffset,
}: {
  code: string
  offset: number
  total: number
  page: number
  setOffset: (offset: number) => void
}) {
  const credit = code === 'UNL'
  if (!credit && total <= page) return null
  return (
    <div
      style={{
        padding: '10px 24px',
        borderTop: `1px solid ${C.border}`,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 10,
        justifyContent: 'flex-end',
      }}
    >
      {credit && (
        <span style={{ fontSize: 12, marginInlineEnd: 'auto' }}>
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" style={linkStyle}>
            Some coordinates © OpenStreetMap contributors
          </a>
        </span>
      )}
      {total > page && (
        <>
          <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
            {offset + 1}–{Math.min(offset + page, total)} OF {total.toLocaleString()}
          </span>
          <Btn small variant="ghost" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - page))}>
            ← PREV
          </Btn>
          <Btn small variant="ghost" disabled={offset + page >= total} onClick={() => setOffset(offset + page)}>
            NEXT →
          </Btn>
        </>
      )}
    </div>
  )
}
