import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Resume uploads for the AI career roadmap (the action itself refuses files over 4 MB)
      bodySizeLimit: "5mb",
    },
  },
};

export default nextConfig;
