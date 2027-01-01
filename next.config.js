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
  // /home always opens the inbox (src/app/(dashboard)/home/page.tsx). The addresses of the pages follow the side menu, and the ones
  // from before are not kept (docs/adr/0123). Some programs write the & of a link as %26: src/features/navigation/lib/address.ts.
}

module.exports = nextConfig
