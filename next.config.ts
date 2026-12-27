import type { NextConfig } from "next";

// The old studio and the business dashboard are not part of the public demo.
// Set ENABLE_CLASSIC=1 to bring them back.
const classicOn = process.env.ENABLE_CLASSIC === '1';

const nextConfig: NextConfig = {
  // The static landing page lives in public/launch/. Serve it at /launch.
  async rewrites() {
    return [{ source: '/launch', destination: '/launch/index.html' }];
  },
  async redirects() {
    if (classicOn) return [];
    return [
      { source: '/classic', destination: '/', permanent: false },
      { source: '/mission-control', destination: '/', permanent: false },
    ];
  },
};

export default nextConfig;
