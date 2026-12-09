import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { canonicalOrigin, siteUrl } from "../src/lib/site";
import { legacyWorkersDevRedirect } from "../src/lib/canonical-host";
import { proxy } from "../src/proxy";

const page = new URL("https://data-center-atlas.sefa9620.workers.dev/united-kingdom/equinix-ld8?tab=overview");

test("the default canonical origin is the custom domain", () => {
  assert.equal(canonicalOrigin, "https://datacenteratlas.sefaoruc.com");
  assert.equal(siteUrl.origin, process.env.ATLAS_SITE_URL ? new URL(process.env.ATLAS_SITE_URL).origin : canonicalOrigin);
});

test("the stable workers.dev host 301s to the same path on the custom domain", () => {
  assert.equal(
    legacyWorkersDevRedirect("data-center-atlas.sefa9620.workers.dev", page),
    "https://datacenteratlas.sefaoruc.com/united-kingdom/equinix-ld8?tab=overview",
  );
  assert.equal(
    legacyWorkersDevRedirect("DATA-CENTER-ATLAS.SEFA9620.WORKERS.DEV:443", page),
    "https://datacenteratlas.sefaoruc.com/united-kingdom/equinix-ld8?tab=overview",
  );
  const root = new URL("https://data-center-atlas.sefa9620.workers.dev/");
  assert.equal(legacyWorkersDevRedirect("data-center-atlas.sefa9620.workers.dev", root), "https://datacenteratlas.sefaoruc.com/");
});

test("local dev, the custom domain, and preview hosts are not redirected", () => {
  for (const host of [
    "localhost:3000",
    "localhost:3001",
    "localhost:3002",
    "127.0.0.1:8787",
    "[::1]:3000",
    "datacenteratlas.sefaoruc.com",
    // Cloudflare version URL: <version-prefix>-<worker>.<account>.workers.dev
    "a1b2c3d4-data-center-atlas.sefa9620.workers.dev",
    // Branch preview: <preview-name>-<worker>.<account>.workers.dev
    "staging-data-center-atlas.sefa9620.workers.dev",
  ]) {
    assert.equal(legacyWorkersDevRedirect(host, page), null, host);
  }
});

test("proxy returns a 301 for the old workers.dev host and serves other hosts", () => {
  const legacy = new NextRequest("https://data-center-atlas.sefa9620.workers.dev/about?from=share", {
    headers: { host: "data-center-atlas.sefa9620.workers.dev" },
  });
  const redirected = proxy(legacy);
  assert.equal(redirected.status, 301);
  assert.equal(redirected.headers.get("location"), "https://datacenteratlas.sefaoruc.com/about?from=share");

  const local = new NextRequest("http://localhost:3002/about", { headers: { host: "localhost:3002" } });
  assert.equal(proxy(local).status, 200);
  const preview = new NextRequest("https://staging-data-center-atlas.sefa9620.workers.dev/about", {
    headers: { host: "staging-data-center-atlas.sefa9620.workers.dev" },
  });
  assert.equal(proxy(preview).status, 200);
  const canonical = new NextRequest("https://datacenteratlas.sefaoruc.com/about", {
    headers: { host: "datacenteratlas.sefaoruc.com" },
  });
  assert.equal(proxy(canonical).status, 200);
});
