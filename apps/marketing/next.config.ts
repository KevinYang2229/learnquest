import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source through their public exports.
  transpilePackages: ['@learnquest/ui', '@learnquest/contracts'],
};

export default nextConfig;
