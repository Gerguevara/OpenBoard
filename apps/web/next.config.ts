import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
loadEnvConfig(path.resolve(currentDir, '../..'));

const nextConfig: NextConfig = {
  transpilePackages: ['@openboard/shared'],
  reactStrictMode: true,
};

export default nextConfig;
