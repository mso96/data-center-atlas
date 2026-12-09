import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AiPowerStory, HomesStory, OwnershipStory } from "../src/components/insights/stories";
import { Methodology } from "../src/components/insights/story-page";
import { DemoDataCenterRepository } from "../src/data/demo/repository";
import { loadStories } from "../src/data/stories";

test("the methodology disclosure is a native <details>, closed by default", () => {
  const html = renderToStaticMarkup(createElement(Methodology, null, createElement("p", null, "Sources")));
  assert.match(html, /^<details class="methodology" id="how-we-calculated"><summary>How we calculated this<\/summary>/);
  assert.doesNotMatch(html, /<details[^>]*\sopen/);
});

test("each story reads first and keeps every source and calculation in the closed section at the very bottom", async () => {
  const stories = await loadStories(new DemoDataCenterRepository());
  for (const Story of [AiPowerStory, HomesStory, OwnershipStory]) {
    const html = renderToStaticMarkup(createElement(Story, { stories }));
    const details = html.indexOf("<details");
    assert.ok(details > 0, `${Story.name} has a methodology disclosure`);
    assert.equal(html.match(/<details/g)?.length, 1, `${Story.name} has one disclosure`);
    assert.doesNotMatch(html, /<details[^>]*\sopen/, `${Story.name} disclosure starts closed`);
    assert.ok(html.endsWith("</details>"), `${Story.name} disclosure is the last thing`);
    const body = html.slice(0, details);
    assert.match(body, /<h1 /, `${Story.name} body has the headline`);
    // Citations and licences stay out of the story body.
    for (const citation of ["licensed under", "CC BY 4.0", "Open Government Licence", "retrieved", "How we calculated"]) {
      assert.ok(!body.includes(citation), `${Story.name} body has no "${citation}"`);
    }
  }
});
