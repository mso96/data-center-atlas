import type { NextConfig } from "next";
import facilityRedirects from "./src/data/facility-redirects.json";

const nextConfig: NextConfig = {
  // Resolve local profile metadata before headers, including true 404 responses.
  htmlLimitedBots: /.*/,
  // Facility URLs retired by `npm run curate` (renamed to the official name) keep working.
  // 301 rather than Next's default 308: these are GET-only pages and 301 is universally cached.
  async redirects() {
    return facilityRedirects.map(({ from, to }) => ({ source: from, destination: to, statusCode: 301 as const }));
  },
  webpack(config, { webpack }) {
    if (process.env.ATLAS_RUNTIME === "cloudflare") {
      config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^@\/data$/, `${process.cwd()}/src/data/cloudflare.ts`));
    }
    return config;
  },
};

export default nextConfig;
