import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GithubLink } from "../src/components/layout/github-link";

test("header GitHub link points to the public repo and opens safely in a new tab", () => {
  const html = renderToStaticMarkup(createElement(GithubLink));
  assert.match(html, /href="https:\/\/github\.com\/mso96\/data-center-atlas"/);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /aria-label="Contribute on GitHub — PRs welcome"/);
  assert.match(html, /PRs welcome/);
  assert.doesNotMatch(html, /<img/);
});
