'use client'
import type { ReactNode } from 'react'

/**
 * The parts of a page can still be on their way when React starts with the frame around them. It then waits, and starts that element
 * again. When the element is a plain one (div, main), React 19 goes on looking for it among its own children, does not find it,
 * reports error 418 and draws the whole page a second time. A component is started again without that fault: so the parts stand in
 * one, and never straight in the div or the main.
 */
const Parts = ({ children }: { children: ReactNode }) => children

/** The whole window: the side menu and the page beside it */
export const AppShell = ({ children }: { children: ReactNode }) => (
  <div className="byk-shell" style={{ display: 'flex', minHeight: '100vh', background: 'var(--byk-bg)' }}>
    <Parts>{children}</Parts>
  </div>
)

/** The page beside the side menu */
export const AppMain = ({ children }: { children: ReactNode }) => (
  <main className="byk-main" style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
    <Parts>{children}</Parts>
  </main>
)
