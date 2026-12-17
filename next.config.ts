import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Node-only spreadsheet reader; load it at runtime instead of bundling it.
  serverExternalPackages: ["read-excel-file", "unzipper"],
  experimental: { serverActions: { bodySizeLimit: "21mb" } },
  poweredByHeader: false,
};

export default nextConfig;
