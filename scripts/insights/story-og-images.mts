// Renders the three story share cards in public/og from the same numbers the pages show.
// Text and simple shapes only: no logos, photos or third-party imagery. Needs Google Chrome.
// Usage: node --import tsx scripts/insights/story-og-images.mts [path/to/atlas.sqlite]
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDatabase } from "../../src/data/sqlite/database";
import { SqliteDataCenterRepository } from "../../src/data/sqlite/repository";
import { loadStories } from "../../src/data/stories";
import { comparisonFactors as factors } from "../../src/data/comparison-factors";
import { NO_CONTROLLER } from "../../src/domain/ownership";

const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const db = openDatabase(process.argv[2] ?? "data/atlas.sqlite", true);
const stories = await loadStories(new SqliteDataCenterRepository(db));
db.close();

const whole = (n: number) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 }).format(n);
const one = (n: number) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(n);
const pct = (n: number) => `${whole(n * 100)}%`;
const millions = (n: number) => n >= 1e6 ? `${one(n / 1e6)}m` : whole(Math.round(n / 100) * 100);
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

type Bar = { label: string; value: number; text: string };
const bars = (rows: Bar[]) => {
  const max = Math.max(...rows.map(r => r.value));
  return rows.map(r => `<div class="bar"><span class="l">${escape(r.label)}</span><span class="t"><i style="width:${(r.value / max * 100).toFixed(1)}%"></i></span><span class="v">${escape(r.text)}</span></div>`).join("");
};

const card = (kicker: string, figure: string, title: string, chart: string, foot: string) => `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;width:1200px;height:630px;background:#050505;overflow:hidden;font-family:-apple-system,"Helvetica Neue",Arial,sans-serif;color:#F5F5F5}
  .wrap{position:absolute;inset:56px 64px 48px 64px;display:grid;grid-template-columns:520px 1fr;gap:56px}
  .brand{font-size:22px;letter-spacing:-.3px;color:#A3A3A3}.brand b{color:#F5F5F5;font-weight:650}
  .kicker{margin-top:34px;font-size:15px;font-weight:600;letter-spacing:3.2px;color:#F97316}
  .fig{margin-top:14px;font-size:118px;line-height:1;font-weight:500;letter-spacing:-5px;color:#F97316}
  h1{margin:18px 0 0;font-size:34px;line-height:1.16;font-weight:500;letter-spacing:-1px}
  .foot{position:absolute;left:64px;right:64px;bottom:26px;font-size:15px;color:#737373}
  .chart{align-self:center;display:flex;flex-direction:column;gap:20px}
  .bar{display:grid;grid-template-columns:1fr auto;gap:6px 12px}.l{font-size:18px;color:#D4D4D4}.v{font-size:18px;color:#F5F5F5;font-variant-numeric:tabular-nums}
  .t{grid-column:1/-1;height:12px;background:#1c1c1c;border-radius:99px;overflow:hidden}.t i{display:block;height:100%;background:#F97316;border-radius:99px;min-width:3px}
</style></head><body><div class="wrap"><div><div class="brand">Data Center <b>Atlas</b> · UK insights</div>
<div class="kicker">${kicker}</div><div class="fig">${figure}</div><h1>${title}</h1></div>
<div class="chart">${chart}</div></div><div class="foot">${foot}</div></body></html>`;

const q = stories.queue, h = stories.homes, o = stories.ownership;
const images: Record<string, string> = {
  "story-ai-power.png": card("THE AI POWER QUEUE", `${one(q.knownDataCentres.ratio ?? 0)}×`,
    `more data-centre capacity queuing for the grid in London and the East than is connected today`,
    bars([
      { label: "Connected today", value: q.knownDataCentres.operationalMva, text: `${whole(q.knownDataCentres.operationalMva)} MVA` },
      { label: "In UKPN's data-centre pipeline", value: q.knownDataCentres.pipelineMva, text: `${whole(q.knownDataCentres.pipelineMva)} MVA` },
      { label: factors.powerStation.name, value: factors.powerStation.mw, text: `${whole(factors.powerStation.mw)} MW` },
    ]),
    `Up to ${pct(q.headline.peakShare)} of UK winter peak · UK Power Networks (CC BY 4.0), DUKES 2026, GOV.UK`),
  "story-homes.png": card("HOW MANY HOMES?", millions(h.totalHomes),
    `homes' electricity, at most, from the ${whole(h.covered)} UK data centres that publish a power figure`,
    bars(h.top.slice(0, 5).map(site => ({ label: site.name, value: site.power.homes, text: millions(site.power.homes) }))),
    `Ofgem typical home: ${whole(factors.home.kwhPerYear)} kWh a year · capacity running all year is a ceiling`),
  "story-who-owns.png": card("WHO OWNS THE UK'S INTERNET", pct(o.foreignShare),
    `at least: UK data centres we traced that answer to an owner registered outside the UK`,
    bars(o.byCountry.slice(0, 5).map(row => ({ label: row.country === NO_CONTROLLER ? "UK company, no owner named above it" : row.country, value: row.sites, text: `${whole(row.sites)} sites` }))),
    `${whole(o.covered)} of ${whole(o.visible)} sites traced through the Companies House PSC register and GLEIF`),
};

const dir = mkdtempSync(path.join(tmpdir(), "atlas-story-og-"));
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
