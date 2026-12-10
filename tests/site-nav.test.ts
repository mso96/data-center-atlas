import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteNav, siteLinks } from "../src/components/layout/site-nav";
import { storyPaths } from "../src/components/insights/stories";

const hrefs = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map(match => match[1]);

test("header nav lists Insights, Timeline, Quiz, Ownership, About & sources, in that order", () => {
  assert.deepEqual(siteLinks.map(link => link.label), ["Insights", "Timeline", "Quiz", "Ownership", "About & sources"]);
  assert.equal(siteLinks.find(link => link.id === "quiz")?.href, "/quiz");
});

test("Ownership points at the existing ownership overview story", () => {
  assert.equal(siteLinks.find(link => link.id === "ownership")?.href, storyPaths.ownership);
});

test("SiteNav renders the links inline and in the compact menu, then the GitHub link", () => {
  const html = renderToStaticMarkup(createElement(SiteNav, { current: "quiz", map: { href: "/" } }));
  const internal = ["/", "/insights", "/timeline", "/quiz", storyPaths.ownership, "/about"];
  assert.deepEqual(hrefs(html), [...internal, ...internal, "https://github.com/mso96/data-center-atlas"]);
  assert.equal(html.match(/aria-current="page"/g)?.length, 2);
  assert.match(html, /aria-current="page"[^>]*>Quiz</);
  assert.match(html, /<details class="header-menu"><summary>/);
});

test("the map page has no Map link; site pages keep Back to map with the explorer query", () => {
  assert.doesNotMatch(renderToStaticMarkup(createElement(SiteNav)), />Map</);
  const site = renderToStaticMarkup(createElement(SiteNav, { map: { href: "/?city=london", back: true } }));
  assert.match(site, /href="\/\?city=london"[^>]*>.*?Back to map/);
  assert.doesNotMatch(site, /aria-current/);
});
