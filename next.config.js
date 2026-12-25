// npm run test:reach needs to know which line of the source a line of the build is. Never on for the real app.
const MEASURE = process.env.MEASURE_REACH === '1'

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Mail libraries use Node sockets: load them as-is on the server instead of bundling them.
  serverExternalPackages: ['imapflow', 'mailparser', 'nodemailer'],
  // Going back to a page seen in the last 5 minutes shows it at once from the browser's memory;
  // src/components/RefreshOnReturn.tsx then reloads it behind the page.
  experimental: { staleTimes: { dynamic: 300, static: 300 }, serverSourceMaps: MEASURE },
  productionBrowserSourceMaps: MEASURE,
  // The Organizations screen used to live at /platform/companies: old links and bookmarks still open it.
  // /home always opens the inbox: sent there directly, so the server does not prepare two pages after sign-in.
  redirects: async () => [
    // The app lives at mylogistics.bykonsol.app since 26 December 2026. Pages of the older addresses go there with
    // their path and question. Server routes and files stay: outside services still call the old addresses, and a tab
    // that was open during the move still loads its parts. Not permanent, because browsers never forget a permanent one.
    {
      source: '/:path((?!api/|_next/|.*\\.[a-z0-9]+$).*)',
      has: [{ type: 'host', value: 'bykonsol\\.(?:vercel\\.)?app' }],
      destination: 'https://mylogistics.bykonsol.app/:path',
      permanent: false,
    },
    { source: '/platform/companies', destination: '/platform/organizations', permanent: true },
    // The External Organizations screen (Partners before) used to live at /stakeholders.
    { source: '/stakeholders/:path*', destination: '/external-organizations/:path*', permanent: true },
    { source: '/partner-data', destination: '/external-organization-data', permanent: true },
    // The Goods & Services screens used to live at /admin/items.
    { source: '/admin/items/:path*', destination: '/admin/goods&services/:path*', permanent: true },
    // Some programs write the & of a link as %26.
    { source: '/admin/goods%26services/:path*', destination: '/admin/goods&services/:path*', permanent: true },
    { source: '/home', destination: '/inbox', permanent: false },
  ],
}

module.exports = nextConfig
