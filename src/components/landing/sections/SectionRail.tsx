import type { LandingContent, Section } from '../content'

type Props = { s: Section; si: number; count: number; up: (change: (page: LandingContent) => void) => void }

/** Moves, hides, names and removes a section while the page is edited */
export function SectionRail({ s, si, count, up }: Props) {
  const move = (by: number) =>
    up(n => {
      const [x] = n.sections.splice(si, 1)
      n.sections.splice(si + by, 0, x)
    })
  const change = (fn: (section: Section) => void) => up(n => fn(n.sections[si]))
  const remove = () => {
    if (window.confirm('Remove this whole section from the page?')) up(n => void n.sections.splice(si, 1))
  }
  return (
    <div className="lv-rail" role="toolbar" aria-label={`Section tools: ${s.title}`}>
      <button type="button" aria-label="Move section up" disabled={si === 0} onClick={() => move(-1)}>
        ↑
      </button>
      <button type="button" aria-label="Move section down" disabled={si === count - 1} onClick={() => move(1)}>
        ↓
      </button>
      <button
        type="button"
        onClick={() =>
          change(x => {
            x.show = !x.show
          })
        }
      >
        {s.show ? 'Hide' : 'Show'}
      </button>
      <label className="lv-navlabel">
        In menu as
        <input
          value={s.navLabel}
          placeholder="not in menu"
          onChange={e => {
            const v = e.target.value
            change(x => {
              x.navLabel = v
            })
          }}
        />
      </label>
      <button type="button" className="lv-danger" onClick={remove}>
        Remove
      </button>
    </div>
  )
}
