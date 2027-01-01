import Link from '@/shared/lib/nav'

/** There is no such page, or it has another place in the menu now */
export default function NotFound() {
  return (
    <div style={{ padding: '64px 24px', textAlign: 'center', fontFamily: "'Poppins',sans-serif" }}>
      <div style={{ fontWeight: 700, fontSize: 40, color: '#129AF1' }}>404</div>
      <h1 style={{ fontWeight: 600, fontSize: 18, color: 'var(--byk-text)', margin: '8px 0 20px' }}>
        This page could not be found.
      </h1>
      <Link href="/start" style={{ color: '#129AF1', fontWeight: 600, fontSize: 14 }}>
        Usual start page
      </Link>
    </div>
  )
}
