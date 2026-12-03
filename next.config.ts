import type { NextConfig } from "next";

// Files read at run time with fs (not imported), which Vercel's bundler cannot detect on its own.
// Listed per route so each serverless function only carries what it reads.
const ANALYTICS = "./data/analytics/**/*.json"; // trends page + market preview on login/signup
const JOBS_EXPORT = "./data/jobs.json"; // admin data import
const TOOL_VOCABULARY = "./data/tool_vocabulary.json"; // CV skill reading

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Resume uploads for the AI career roadmap (the action itself refuses files over 4 MB)
      bodySizeLimit: "5mb",
    },
  },
  outputFileTracingIncludes: {
    "/login": [ANALYTICS],
    "/signup": [ANALYTICS],
    "/dashboard/trends": [ANALYTICS],
    "/dashboard/admin": [JOBS_EXPORT, "./data/analytics/meta.json"],
    "/dashboard/admin/import": [JOBS_EXPORT],
    "/dashboard/roadmap": [TOOL_VOCABULARY],
  },
};

export default nextConfig;
