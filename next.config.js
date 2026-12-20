/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Produce a self-contained server (.next/standalone) for a small Docker image.
  output: "standalone",
};

module.exports = nextConfig;
