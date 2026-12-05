import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  devIndicators: false,
  allowedDevOrigins: ['localhost', '127.0.0.1'],
  async rewrites() {
    const target =
      process.env.AUTH_PROXY_TARGET ||
      process.env.VITE_GLOB_AUTH_API_URL ||
      'http://127.0.0.1:8080';
    if (target.replace(/\/$/, '') === '/api/auth') return [];
    return [
      {
        source: '/api/auth/:path*',
        destination: `${target}/:path*`
      }
    ];
  },
  output: process.env.BUILD_STANDALONE === 'true' ? 'standalone' : undefined,
  transpilePackages: ['geist'],
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production'
  }
};

export default nextConfig;
