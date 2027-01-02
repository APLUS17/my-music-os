import type { NextConfig } from "next";


/**
 * Browser safety rules, sent with every page and API answer.
 * - Scripts: our own plus inline ones (Next.js writes small inline scripts to start the page).
 *   No eval in production. `wasm-unsafe-eval` is for the beat-sectioning worker and the 3D player decoder.
 * - Styles: our own, inline styles (React sets them), and Google Fonts.
 * - Images/audio: ours, data:, and blob: (your beats and takes are played from blob: links).
 * - Network calls from the page: our own server only (+ the player's model host).
 * - Nobody else may put LYRIQ in a frame (clickjacking).
 */
const isDev = process.env.NODE_ENV !== 'production';
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.mint.gg${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://cdn.mint.gg",
  "media-src 'self' data: blob: https://cdn.mint.gg",
  "connect-src 'self' blob: data: https://cdn.mint.gg https://fonts.googleapis.com https://fonts.gstatic.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // The microphone is the one powerful feature LYRIQ uses; everything else is off.
  { key: 'Permissions-Policy', value: 'microphone=(self), camera=(), geolocation=(), payment=(), usb=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // Server answers are never cached, and are only for LYRIQ's own pages (no `Access-Control-Allow-Origin: *`).
      {
        source: '/api/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
        ],
      },
      // Service worker must always revalidate so installed PWAs pick up new deploys immediately.
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
        ],
      },
    ];
  },
  // The static landing page lives in public/launch/. Serve it at /launch.
  async rewrites() {
    return [{ source: '/launch', destination: '/launch/index.html' }];
  },
  // Lets src/app/global-not-found.tsx answer unknown addresses (LYRIQ's layout lives in a route group).
  experimental: { globalNotFound: true },
  async redirects() {
    return [
      { source: '/classic', destination: '/', permanent: false },
      { source: '/mission-control', destination: '/', permanent: false },
    ];
  },
};

export default nextConfig;
