import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: { "/superAdmin/help": ["./db/qa/*.sql"], "/superAdmin/qa-data": ["./db/qa/*.sql"] },
  experimental: { serverActions: { bodySizeLimit: "22mb" } },
};

export default nextConfig;
