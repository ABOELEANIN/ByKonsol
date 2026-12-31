'use client'
import dynamic from 'next/dynamic'

/** AcidNotNeeded, loaded only for a purchase from or into a zone */
export default dynamic(() => import('./AcidNotNeeded'))
