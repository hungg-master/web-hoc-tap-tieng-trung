const config = {
  ...(process.env.BUILD_STANDALONE === 'true' ? { output: 'standalone' } : {}),
  devIndicators: false,
  poweredByHeader: false,
  experimental: { proxyClientMaxBodySize: '28mb' },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: (process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000') + '/api/:path*',
      },
    ];
  },
};
export default config;
