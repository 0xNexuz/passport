/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The share card reads its fonts from disk; make sure they ship with that function.
  outputFileTracingIncludes: { "/api/card": ["./assets/fonts/*"] },
};
export default nextConfig;
