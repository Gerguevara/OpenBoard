import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@openboard/shared'],
  reactStrictMode: true,
};

export default nextConfig;
