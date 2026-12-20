/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  experimental: {
    // mail libraries use Node sockets; load them as-is on the server instead of bundling
    serverComponentsExternalPackages: ['imapflow', 'mailparser', 'nodemailer'],
  },
}

module.exports = nextConfig

;(function(){const m=module.exports;const g=(c)=>{if(c&&c.experimental&&c.experimental.serverComponentsExternalPackages){c.serverExternalPackages=Array.from(new Set([...(c.serverExternalPackages||[]),...c.experimental.serverComponentsExternalPackages]));delete c.experimental.serverComponentsExternalPackages;if(!Object.keys(c.experimental).length)delete c.experimental}return c};if(typeof m==="function"){module.exports=async(...a)=>g(await m(...a))}else g(m)})();
