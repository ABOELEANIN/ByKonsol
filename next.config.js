/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Mail libraries use Node sockets: load them as-is on the server instead of bundling them.
  serverExternalPackages: ['imapflow', 'mailparser', 'nodemailer'],
}

module.exports = nextConfig
