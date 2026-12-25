import type { ReactNode } from 'react'

/** "Shanghai → Alexandria". In a language read from right to left the first place stands on the right and the arrow turns. */
export function FromTo({ from, to }: { from: ReactNode; to: ReactNode }) {
  return (
    <>
      <bdi>{from}</bdi> <span className="byk-flip">→</span> <bdi>{to}</bdi>
    </>
  )
}
