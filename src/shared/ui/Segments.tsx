export type Choice = readonly [value: string, name: string, hint?: string]
type SegmentsProps = {
  label: string
  /** the label stands in front of the buttons; otherwise it is only read aloud */
  shown?: boolean
  value: string
  set: (v: string) => void
  choices: readonly Choice[]
}
/** A row of buttons of which one is chosen, such as the categories of transport */
export function Segments({ label, shown, value: cur, set, choices }: SegmentsProps) {
  return (
    <div
      role="group"
      aria-label={label}
      style={{
        display: 'inline-flex',
        flexWrap: 'wrap',
        maxWidth: '100%',
        background: 'var(--byk-surface)',
        border: '1px solid var(--byk-border)',
        borderRadius: 7,
        padding: 2,
      }}
    >
      {shown && (
        <span style={{ alignSelf: 'center', padding: '0 8px', fontSize: 11, fontWeight: 600, color: 'var(--byk-sub)' }}>
          {label}
        </span>
      )}
      {choices.map(([val, name, hint]) => (
        <button
          key={val || 'all'}
          type="button"
          title={hint}
          aria-pressed={cur === val}
          onClick={() => set(val)}
          style={{
            padding: '5px 10px',
            minHeight: 36,
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            cursor: 'pointer',
            border: 'none',
            borderRadius: 5,
            background: cur === val ? '#129AF1' : 'transparent',
            color: cur === val ? '#04111A' : 'var(--byk-sub)',
            fontWeight: cur === val ? 700 : 400,
          }}
        >
          {name}
        </button>
      ))}
    </div>
  )
}
