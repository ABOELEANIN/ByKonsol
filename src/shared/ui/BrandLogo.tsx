import type { CSSProperties } from 'react'
import { BykMark } from './BykMark'

/** The MyLogistics logo, the owner's picture with its own dark ground (brand guide of 26 December 2026). Never write it
 *  as text, recolour it or put it on a light ground. Narrower than 300 px its second line cannot be read, so the mark
 *  stands alone there. The box around it decides the width. */
export function BrandLogo({ max = 371, style }: { max?: number; style?: CSSProperties }) {
  return (
    <span className="byk-logo" style={{ maxWidth: max, ...style }}>
      <img
        src="/pwa/MyLogistics_logo_1x.png"
        srcSet="/pwa/MyLogistics_logo_1x.png 743w, /pwa/MyLogistics_logo_2x.png 1486w"
        sizes={`${max}px`}
        width={743}
        height={148}
        alt="MyLogistics, ByKONSOL · Logistics Orchestration"
      />
      <span className="byk-logo-mark">
        <BykMark size={48} on="dark" />
      </span>
    </span>
  )
}

/** The logo on top of a sign-in card, over its full width; the card gives its paddings as --pad-top and --pad-side */
export const CardLogo = () => (
  <div className="byk-card-logo">
    <BrandLogo />
  </div>
)
