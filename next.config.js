/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Mail libraries use Node sockets: load them as-is on the server instead of bundling them.
  serverExternalPackages: ['imapflow', 'mailparser', 'nodemailer'],
  // Going back to a page seen in the last 5 minutes shows it at once from the browser's memory;
  // src/components/RefreshOnReturn.tsx then reloads it behind the page.
  experimental: { staleTimes: { dynamic: 300, static: 300 } },
  // The Organizations screen used to live at /platform/companies: old links and bookmarks still open it.
  redirects: async () => [{ source: '/platform/companies', destination: '/platform/organizations', permanent: true }],
}

module.exports = nextConfig
