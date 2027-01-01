'use client'
import dynamic from 'next/dynamic'

/** DeclarationNewsCard, loaded after the rest of the page */
export default dynamic(() => import('./DeclarationNewsCard'))
