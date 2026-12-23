/** One blue for every page icon: the anchor of FORWARDERS & RATES (owner, 23 Dec 2026). */
const TOP = '#54CEFE'
const FACE = '#3FA9DD'
const DEEP = '#1B6FA8'
const EDGE = '#084A80'

/** The drawing of each page, on a 24 × 24 grid; parts are separated by |. */
export const PAGE_ICONS: Record<string, string> = {
  '/profile': 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8|M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1',
  '/document-settings': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z|M14 2v6h6|M8 13h8|M8 17h5|M8 9h2',
  '/admin/sessions':
    'M5 4h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1|M8 19h8|M12 15v4|M15 20h6v-1a2 2 0 0 0-2-2h-2',
  '/admin/settings':
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6|M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1',
  '/director': 'M3 21h18|M5 21V7l7-4 7 4v14|M9 21v-6h6v6|M9 10h.01|M15 10h.01',
  '/lm-ld':
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2|M9 7a4 4 0 1 0 0 .01|M22 21v-2a4 4 0 0 0-3-3.87|M16 3.13a4 4 0 0 1 0 7.75',
  '/my-map':
    'M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z|M15 5.764v15|M9 3.236v15',
  '/inbox/personal': 'M3 5h18v14H3z|M3 7l9 6 9-6',
  '/inbox/shared':
    'M22 12h-6l-2 3h-4l-2-3H2|M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z',
  '/whatsapp': 'M7.9 20A9 9 0 1 0 4 16.1L2 22z|M9 10h.01|M12 10h.01|M15 10h.01',
  '/whatsapp-setup': 'M7.9 20A9 9 0 1 0 4 16.1L2 22z|M12 9v6|M9 12h6',
  '/dashboard': 'M3 3h7v9H3z|M14 3h7v5h-7z|M14 12h7v9h-7z|M3 16h7v5H3z',
  '/portal': 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z|M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z|M6.2 18.4a7 7 0 0 1 11.6 0',
  '/shipments':
    'M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 .6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1|M19.38 20A11.6 11.6 0 0 0 21 14l-9-4-9 4c0 2.9.94 5.34 2.81 7.76|M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6|M12 10v4|M12 2v3',
  '/templates': 'M3 3h8v8H3z|M13 13h8v8h-8z|M7 11v4a2 2 0 0 0 2 2h4',
  '/assignments': 'M16 3l4 4-4 4|M20 7H4|M8 21l-4-4 4-4|M4 17h16',
  '/admin/process-map':
    'M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z|M18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z|M12 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z|M6 9v1a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V9|M12 12v3',
  '/orders/purchase':
    'M8 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2z|M19 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2z|M2 2h3l2.7 12.4a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 2-1.6L22 6H6',
  '/orders/sales':
    'M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z|M7.5 7.5h.01',
  '/external-organizations':
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2|M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z|M22 21v-2a4 4 0 0 0-3-3.87|M16 3.13a4 4 0 0 1 0 7.75',
  '/external-organization-data': 'M3 10l9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z|M9 22V12h6v10',
  '/organisation':
    'M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18z|M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2|M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2|M10 6h4|M10 10h4|M10 14h4|M10 18h4',
  '/departments': 'M12 2 2 7l10 5 10-5-10-5z|M2 17l10 5 10-5|M2 12l10 5 10-5',
  '/email-setup': 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z|M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94',
  '/settings': 'M4 21v-7|M4 10V3|M12 21v-9|M12 8V3|M20 21v-5|M20 12V3|M1 14h6|M9 8h6|M17 16h6',
  '/reports/overview': 'M21.21 15.89A10 10 0 1 1 8 2.83|M22 12A10 10 0 0 0 12 2v10z',
  '/reports/shipments':
    'M9 2h6v4H9z|M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2|M9 12h6|M9 16h6',
  '/reports/steps': 'M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16z|M12 10v4l2 2|M10 2h4',
  '/reports/overdue':
    'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z|M12 9v4|M12 17h.01',
  '/reports/forwarders': 'M12 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6z|M12 22V8|M5 12H2a10 10 0 0 0 20 0h-3',
  '/reports/tools': 'M3 3v18h18|M8 17v-5|M13 17V8|M18 17v-9',
  '/admin': 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  '/admin/master-data':
    'M12 2c4.97 0 9 1.34 9 3s-4.03 3-9 3-9-1.34-9-3 4.03-3 9-3z|M21 12c0 1.66-4 3-9 3s-9-1.34-9-3|M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5',
  '/admin/locations': 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z|M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  '/admin/goods&services':
    'M16.5 9.4 7.5 4.21|M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z|M3.27 6.96 12 12.01l8.73-5.05|M12 22.08V12',
  '/admin/change-log': 'M3 12a9 9 0 1 0 3-6.7L3 8|M3 3v5h5|M12 7v5l4 2',
  '/admin/tools':
    'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
  '/admin/integrations': 'M12 22v-5|M9 8V2|M15 8V2|M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z',
  '/platform/organizations': 'M3 21h18|M5 21V7l8-4v18|M19 21V11l-6-4|M9 9v.01|M9 12v.01|M9 15v.01|M9 18v.01',
  '/admin/access': 'M7.5 21a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11z|M21 2l-9.6 9.6|M15.5 7.5l3 3L22 7l-3-3',
  '/platform/website':
    'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z|M2 12h20|M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
  '/platform/learning': 'M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z|M5 3v4|M3 5h4|M19 17v4|M17 19h4',
  '/platform/learning/legal':
    'M16 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1z|M2 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1z|M7 21h10|M12 3v18|M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2',
  '/admin/data-quality': 'M22 11.1V12a10 10 0 1 1-5.93-9.14|M22 4 12 14l-3-3',
  '/admin/speed': 'M12 14l4-4|M3.34 19a10 10 0 1 1 17.32 0',
  '/admin/engineering-health': 'M22 12h-4l-3 9L9 3l-3 9H2',
  '/documentation': 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20|M9 7h6',
  '/truck-route':
    'M14 17V6a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h1|M9 17h6|M14 9h4l4 4v3a1 1 0 0 1-1 1h-1|M6.5 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z|M17.5 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  '/customs': 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z|M9 12l2 2 4-4',
  '/customs/custody': 'M3 6h18v12H3z|M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z|M6.5 12h.01|M17.5 12h.01',
  '/admin/translations': 'M5 8l6 6|M4 14l6-6 2-3|M2 5h12|M7 2h1|M22 22l-5-10-5 10|M14 18h6',
  '/platform/menu': 'M9 6h12|M9 12h12|M9 18h12|M4 6h.01|M4 12h.01|M4 18h.01',
}

/** Raised, glossy blue button with the drawing of a page on it. `glyph` stands in for a page without a drawing. */
export function PageIcon({
  href,
  glyph = '•',
  size = 22,
  active = false,
}: {
  href: string
  glyph?: string
  size?: number
  active?: boolean
}) {
  const drawing = PAGE_ICONS[href]
  const parts = drawing?.split('|').map(d => <path key={d} d={d} />)
  const u = size / 22
  return (
    <span
      aria-hidden="true"
      translate="no"
      className="notranslate"
      style={{
        width: size,
        height: size,
        borderRadius: 6 * u,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        color: '#FFFFFF',
        fontSize: 13 * u,
        lineHeight: 1,
        background: `radial-gradient(120% 70% at 50% 0%, rgba(255,255,255,.5), rgba(255,255,255,0) 70%), linear-gradient(180deg, ${TOP}, ${FACE} 50%, ${DEEP})`,
        boxShadow: [
          `inset 0 ${u}px 0 rgba(255,255,255,.6)`,
          `inset 0 ${-u}px ${u}px rgba(4,40,75,.45)`,
          `0 ${2 * u}px 0 ${EDGE}`,
          `0 ${3 * u}px ${4 * u}px rgba(0,0,0,.4)`,
          ...(active ? [`0 0 0 2px ${TOP}66`, `0 0 ${10 * u}px ${FACE}`] : []),
        ].join(','),
      }}
    >
      {parts ? (
        <svg
          width={size * 0.7}
          height={size * 0.7}
          viewBox="0 0 24 24"
          fill="none"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <g stroke={EDGE} transform="translate(0 1.8)">
            {parts}
          </g>
          <g stroke="currentColor">{parts}</g>
        </svg>
      ) : (
        glyph
      )}
    </span>
  )
}
