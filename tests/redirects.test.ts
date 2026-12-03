import test from "node:test";
import assert from "node:assert/strict";
import nextConfig from "../next.config";
import facilityRedirects from "../src/data/facility-redirects.json";

test("old facility URLs permanently (301) redirect to the official-name URL", async () => {
  const redirects = await nextConfig.redirects!();
  assert.equal(redirects.length, facilityRedirects.length);
  // Shared links from before the UK curation keep working.
  for (const [from, to] of [
    ["/united-kingdom/london-8-2", "/united-kingdom/equinix-ld8"],
    ["/united-kingdom/slough-2-4", "/united-kingdom/ntt-slough-2"],
    ["/united-kingdom/newcastle-east", "/united-kingdom/pulsant-newcastle-ne-2"],
    // Unhidden in the launch review.
    ["/united-kingdom/1-camberley", "/united-kingdom/gravity-edge-ldn1"],
    ["/united-kingdom/tutis-point", "/united-kingdom/docklands-data-centre-city-reach"],
    // Unhidden in the December 2026 coverage sweep (ONI is now Thrive).
    ["/united-kingdom/oni", "/united-kingdom/thrive-luton-data-centre"],
  ]) {
    const rule = redirects.find(r => r.source === from);
    assert.ok(rule, `missing redirect for ${from}`);
    assert.equal(rule.destination, to);
    assert.equal("statusCode" in rule && rule.statusCode, 301);
  }
  const sources = new Set(redirects.map(r => r.source));
  assert.equal(sources.size, redirects.length, "each old path redirects once");
  for (const r of redirects) {
    // Literal paths only: no pattern characters that Next would interpret.
    assert.match(r.source, /^\/[a-z-]+\/[a-z0-9-]+$/);
    assert.match(r.destination, /^\/[a-z-]+\/[a-z0-9-]+$/);
    assert.ok(!sources.has(r.destination), `${r.destination} is both a target and a redirect (chain or loop)`);
  }
});
