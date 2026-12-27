import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The static landing page lives in public/launch/. Serve it at /launch.
  async rewrites() {
    return [{ source: '/launch', destination: '/launch/index.html' }];
  },
  async redirects() {
    // The old studio and business dashboard were removed. Old bookmarks land on the app.
    return [
      { source: '/classic', destination: '/', permanent: false },
      { source: '/mission-control', destination: '/', permanent: false },
    ];
  },
};

export default nextConfig;
