// Renders one static ownership share card per operating company in the ownership snapshot, to public/og/owners.
// Every site traced to the same company has the same tree, so the sites share its card (55 cards, not 182).
// Reads only src/data/insights/snapshots/ownership.json and listed-uk-companies.ts. Text and simple shapes only:
// no logos, photos or third-party imagery. Needs Google Chrome.
// Usage: node --import tsx scripts/insights/owner-tree-og-images.mts
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import snapshotJson from "../../src/data/insights/snapshots/ownership.json" with { type: "json" };
import type { OwnershipSnapshot } from "../../src/domain/ownership";
import { buildOwnerTree, intermediateCount, ownerTreeImagePath, topLabel, type OwnerNode, type OwnerTree } from "../../src/domain/owner-tree";

const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const snapshot = snapshotJson as unknown as OwnershipSnapshot;
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const retrieved = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(snapshot.retrieved));
const describe = (node: OwnerNode) => [node.country, topLabel(node)].filter(Boolean).join(" · ");
const box = (node: OwnerNode, sub: string, cls = "") => `<div class="box ${cls}"><b>${escape(node.name)}</b><span>${escape(sub)}</span></div>`;

/** Owners on top (up to three), then the companies in between as one count, then the operating company. */
function diagram(tree: OwnerTree): string {
  const { root } = tree;
  if (!root.controllers.length) return box(root, `Operating company · Company no. ${root.companyNumber} · ${describe(root)}`, "top");
  const shown = tree.tops.slice(0, 3);
  const owners = `<div class="branches">${shown.map(top => box(top, describe(top), "top")).join("")}${tree.tops.length > 3 ? `<div class="box"><span>+ ${tree.tops.length - 3} more owners</span></div>` : ""}</div>`;
  const n = intermediateCount(tree);
  const via = n ? `through ${n} ${n === 1 ? "company" : "companies"} on the UK register` : "directly";
  return [owners, tree.shared ? `<div class="shared">Shared control</div>` : "", `<div class="link"><em>${escape(via)}</em></div>`,
    box(root, `Operating company · Company no. ${root.companyNumber}`)].join("");
}

function card(number: string): string {
  const tree = buildOwnerTree(number, snapshot);
  const names = tree.tops.map(top => top.name);
  const headline = names.length > 3 ? `${names.slice(0, 3).join(" + ")} + ${names.length - 3} more` : names.join(" + ");
  const size = headline.length > 90 ? 34 : headline.length > 50 ? 40 : 48;
  const links = tree.depth - 1;
  const line = links
    ? `${tree.shared ? "Shared control of" : "Ultimate control of"} ${tree.root.name}, traced ${links} ${links === 1 ? "link" : "links"} up the Companies House register.`
    : tree.root.kind === "listed"
      ? `${tree.root.name} is listed on the London Stock Exchange Main Market, outside the PSC rules: counted as UK-owned.`
      : `${tree.root.name}: the Companies House register names no controller above it.`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;width:1200px;height:630px;background:#050505;overflow:hidden;font-family:-apple-system,"Helvetica Neue",Arial,sans-serif;color:#F5F5F5}
  .wrap{position:absolute;inset:52px 64px 70px 64px;display:grid;grid-template-columns:440px 1fr;gap:48px}
  .brand{font-size:22px;letter-spacing:-.3px;color:#A3A3A3}.brand b{color:#F5F5F5;font-weight:650}
  .kicker{margin-top:34px;font-size:15px;font-weight:600;letter-spacing:3.2px;color:#F97316}
  h1{margin:16px 0 0;font-size:${size}px;line-height:1.1;font-weight:500;letter-spacing:-1.2px;overflow-wrap:anywhere}
  p{margin:22px 0 0;font-size:21px;line-height:1.4;color:#A3A3A3}
  .tree{align-self:center;display:flex;flex-direction:column;align-items:center}
  .box{box-sizing:border-box;width:100%;max-width:560px;padding:12px 18px;background:#141414;border:1.5px solid #333;border-radius:8px;display:flex;flex-direction:column;gap:3px}
  .box.top{border-color:#F97316}
  .box b{font-size:21px;font-weight:550;line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .box span{font-size:15px;color:#A3A3A3}.box b+span+b{margin-top:8px}
  .link{width:2px;min-height:34px;background:#4a4a4a;position:relative}
  .link em{position:absolute;left:14px;top:50%;transform:translateY(-50%);white-space:nowrap;font-style:normal;font-size:15px;color:#A3A3A3}
  .branches{display:flex;gap:14px;width:100%;max-width:600px;justify-content:center}.branches>.box{flex:1;min-width:0;max-width:420px}
  .branches>.box:nth-child(n+2):nth-last-child(n+1) b{font-size:19px}
  .shared{margin:12px 0 0;padding:4px 14px;border:1px solid #F97316;border-radius:99px;font-size:13px;font-weight:600;letter-spacing:2px;text-transform:uppercase;color:#F97316}
  .link{margin:0;min-height:56px}
  .foot{position:absolute;left:64px;right:64px;bottom:30px;font-size:15px;color:#737373}
</style></head><body><div class="wrap"><div><div class="brand">Data Center <b>Atlas</b> · Ownership tree</div>
<div class="kicker">WHO OWNS IT</div><h1>${escape(headline)}</h1><p>${escape(line)}</p></div>
<div class="tree">${diagram(tree)}</div></div>
<div class="foot">Companies House PSC register (OGL v3.0), read ${escape(retrieved)} · GLEIF where marked · individuals are never named</div></body></html>`;
}

const numbers = [...new Set(Object.values(snapshot.sites).map(site => site.companyNumber))].sort();
const outDir = path.resolve("public/og/owners");
mkdirSync(outDir, { recursive: true });
const wanted = new Set(numbers.map(number => path.basename(ownerTreeImagePath(number))));
for (const file of readdirSync(outDir)) if (file.endsWith(".png") && !wanted.has(file)) rmSync(path.join(outDir, file));
const dir = mkdtempSync(path.join(tmpdir(), "atlas-owner-og-"));
try {
  for (const number of numbers) {
    const name = path.basename(ownerTreeImagePath(number));
    const file = path.join(dir, name.replace(".png", ".html"));
    writeFileSync(file, card(number));
    execFileSync(chrome, ["--headless=new", "--hide-scrollbars", "--no-first-run", `--user-data-dir=${path.join(dir, "profile")}`,
      "--window-size=1200,630", "--force-device-scale-factor=1", `--screenshot=${path.join(outDir, name)}`, `file://${file}`], { stdio: "ignore" });
    console.log(`public/og/owners/${name}`);
  }
} finally { rmSync(dir, { recursive: true, force: true }); }
