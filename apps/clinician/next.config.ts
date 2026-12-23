import type { NextConfig } from "next";
import path from "node:path";
import { securityHeaders } from "../../packages/shared/src/lib/security-headers";
const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders() }];
  },
  transpilePackages: ["@heartbeat/shared"],
  turbopack: { root: path.resolve(process.cwd(), "../..") },
  experimental: {
    // The on-disk dev cache can be left half-written on Windows (antivirus scanning,
    // slow folders) and then crashes Turbopack. Rebuilding in memory is reliable.
    turbopackFileSystemCacheForDev: false,
  },
};
export default config;
