import { readFileSync } from "node:fs";
const config = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
if (config.d1_databases[0].database_id === "00000000-0000-0000-0000-000000000000") {
  throw new Error("Create and populate a D1 database, then set its database_id in wrangler.jsonc. See CLOUDFLARE.md.");
}
const customDomain = (config.routes ?? []).some((route) => route.pattern === "datacenteratlas.sefaoruc.com" && route.custom_domain === true);
if (!customDomain) {
  throw new Error("wrangler.jsonc must route datacenteratlas.sefaoruc.com as a custom domain. See CLOUDFLARE.md.");
}
if (config.workers_dev !== true) {
  throw new Error("Set workers_dev to true so https://data-center-atlas.sefa9620.workers.dev can 301 to the custom domain.");
}
const site = new URL(process.env.ATLAS_SITE_URL || "http://localhost");
if (site.protocol !== "https:" || /^(localhost|127\.|example\.)/.test(site.hostname) || site.hostname.endsWith(".workers.dev")) {
  throw new Error("Set ATLAS_SITE_URL to https://datacenteratlas.sefaoruc.com before deployment (canonical URLs).");
}
