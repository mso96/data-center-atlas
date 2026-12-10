import type { NextConfig } from "next";
import facilityRedirects from "./src/data/facility-redirects.json";

const nextConfig: NextConfig = {
  // Resolve local profile metadata before headers, including true 404 responses.
  htmlLimitedBots: /.*/,
  // The dev-only "N" badge sat over the bottom-left text of full-screen pages (the /timeline coverage note
  // and recording link) and ended up in local screen recordings. Build and runtime errors still show.
  devIndicators: false,
  // Inline the public origin at build time; Workers only see wrangler vars at runtime.
  // When ATLAS_SITE_URL is unset, src/lib/site.ts uses https://datacenteratlas.sefaoruc.com.
  ...(process.env.ATLAS_SITE_URL ? { env: { ATLAS_SITE_URL: process.env.ATLAS_SITE_URL } } : {}),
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
