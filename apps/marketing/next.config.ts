import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source through their public exports.
  transpilePackages: ['@learnopia/ui', '@learnopia/contracts'],
};

export default nextConfig;
