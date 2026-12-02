// Lucide "earth" icon (ISC), as in the site header.
// Renders the static share images in public/og from the local database:
// every public UK site is drawn as a dot at its coordinates. Needs Google Chrome.
// Usage: node scripts/og-images.mjs [path/to/atlas.sqlite]
import { DatabaseSync } from "node:sqlite";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const db = new DatabaseSync(process.argv[2] ?? "data/atlas.sqlite", { readOnly: true });
const visible = "is_demo=0 AND country_code='gb' AND id NOT IN (SELECT facility_id FROM facility_hidden)";
const points = db.prepare(`SELECT latitude AS lat, longitude AS lon FROM facilities
  WHERE ${visible} AND latitude BETWEEN 49 AND 61.5 AND longitude BETWEEN -9 AND 2.5`).all();
const operatorCount = db.prepare(`SELECT count(DISTINCT operator) AS n FROM facilities WHERE ${visible} AND latitude IS NOT NULL`).get().n;
db.close();

// Web Mercator, fitted to the UK and centred in the right-hand part of a 1200×630 card.
const mx = lon => (lon * Math.PI) / 180, my = lat => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const [west, east, south, north] = [-8.3, 1.9, 49.9, 58.8];
const box = { x: 650, y: 18, w: 520, h: 594 };
const k = Math.min(box.w / (mx(east) - mx(west)), box.h / (my(north) - my(south)));
const ox = box.x + (box.w - k * (mx(east) - mx(west))) / 2, oy = box.y + (box.h - k * (my(north) - my(south))) / 2;
const project = ({ lat, lon }) => [ox + k * (mx(lon) - mx(west)), oy + k * (my(north) - my(lat))];
const dots = points.map(project).map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2"/>`).join("");

const card = (kicker, title, line) => `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;width:1200px;height:630px;background:#050505;overflow:hidden;font-family:-apple-system,"Helvetica Neue",Arial,sans-serif;color:#F5F5F5}
  .grid{position:absolute;inset:0;background-image:linear-gradient(#141414 1px,transparent 1px),linear-gradient(90deg,#141414 1px,transparent 1px);background-size:60px 60px;opacity:.7}
  svg{position:absolute;inset:0} .halo circle{fill:#F97316;opacity:.16} .dot circle{fill:#F5F5F5;stroke:#050505;stroke-width:1.2}
  .text{position:absolute;left:72px;top:0;bottom:0;width:600px;display:flex;flex-direction:column;justify-content:center}
  .brand{display:flex;align-items:center;gap:14px;font-size:26px;letter-spacing:-.4px}.brand b{font-weight:650}
  .mark{position:static;width:34px;height:34px}
  .kicker{margin-top:64px;font-size:16px;font-weight:600;letter-spacing:3.4px;color:#F97316}
  h1{margin:18px 0 0;font-size:64px;line-height:1.04;font-weight:500;letter-spacing:-2.4px}
  p{margin:26px 0 0;font-size:23px;line-height:1.45;color:#A3A3A3;max-width:540px}
</style></head><body><div class="grid"></div>
<svg width="1200" height="630"><g class="halo">${dots.replaceAll('r="4.2"', 'r="11"')}</g><g class="dot">${dots}</g></svg>
<div class="text"><div class="brand"><svg class="mark" viewBox="0 0 24 24" fill="none" stroke="#F5F5F5" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21.54 15H17a2 2 0 0 0-2 2v4.54"/><path d="M7 3.34V5a3 3 0 0 0 3 3a2 2 0 0 1 2 2c0 1.1.9 2 2 2a2 2 0 0 0 2-2c0-1.1.9-2 2-2h3.17"/><path d="M11 21.95V18a2 2 0 0 0-2-2a2 2 0 0 1-2-2v-1a2 2 0 0 0-2-2H2.05"/><circle cx="12" cy="12" r="10"/></svg><span>Data Center <b>Atlas</b></span></div>
<div class="kicker">${kicker}</div><h1>${title}</h1><p>${line}</p></div></body></html>`;

const images = {
  "atlas-uk.png": card("UNITED KINGDOM", "UK data centres<br>on one map", `${points.length} sites from ${operatorCount} operators, each checked against the operator’s website or a UK government record.`),
  "facility.png": card("DATA CENTRE PROFILE", "Location, operator<br>and official source", "Every UK site on the map, with its address and a link to where it was confirmed."),
};
const dir = mkdtempSync(path.join(tmpdir(), "atlas-og-"));
mkdirSync("public/og", { recursive: true });
try {
  for (const [name, html] of Object.entries(images)) {
    const file = path.join(dir, name.replace(".png", ".html"));
    writeFileSync(file, html);
    execFileSync(chrome, ["--headless=new", "--hide-scrollbars", "--no-first-run", `--user-data-dir=${path.join(dir, "profile")}`,
      "--window-size=1200,630", "--force-device-scale-factor=1", `--screenshot=${path.resolve("public/og", name)}`, `file://${file}`], { stdio: "ignore" });
    console.log(`public/og/${name}`);
  }
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log(JSON.stringify({ sites: points.length, operators: operatorCount }));
