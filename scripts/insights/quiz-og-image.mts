// Renders the static share card for /quiz to public/og/quiz.png. One generic card: a ?s= result link carries its
// numbers in the page description, because the Cloudflare Worker serves static images only (no per-request rendering).
// Reads src/data/quiz/services.json and the ownership snapshot through the same scoring as the page.
// Text and simple shapes only: no logos, photos or third-party imagery. Needs Google Chrome.
// Usage: node --import tsx scripts/insights/quiz-og-image.mts
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import snapshotJson from "../../src/data/insights/snapshots/ownership.json" with { type: "json" };
import servicesJson from "../../src/data/quiz/services.json" with { type: "json" };
import type { OwnershipSnapshot } from "../../src/domain/ownership";
import { linkCounts, quizProviders, type QuizData } from "../../src/domain/quiz";

const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const data = servicesJson as unknown as QuizData;
const providers = quizProviders(data, snapshotJson as unknown as OwnershipSnapshot);
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const counted = data.services.filter(service => service.hosting.some(link => linkCounts(link, false)));
const onAws = counted.filter(service => service.hosting.some(link => link.provider === "aws" && linkCounts(link, false))).length;
const aws = providers.aws;
const awsOwner = aws.parts[0];
const chips = data.services.map(service => `<span class="chip${service.hosting.some(l => l.provider === "aws" && linkCounts(l, false)) ? " on" : ""}">${escape(service.name)}</span>`).join("");

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;width:1200px;height:630px;background:#050505;overflow:hidden;font-family:-apple-system,"Helvetica Neue",Arial,sans-serif;color:#F5F5F5}
  .wrap{position:absolute;inset:52px 64px 70px 64px;display:grid;grid-template-columns:470px 1fr;gap:44px}
  .brand{font-size:22px;letter-spacing:-.3px;color:#A3A3A3}.brand b{color:#F5F5F5;font-weight:650}
  .kicker{margin-top:34px;font-size:15px;font-weight:600;letter-spacing:3.2px;color:#F97316}
  h1{margin:16px 0 0;font-size:52px;line-height:1.06;font-weight:500;letter-spacing:-1.6px}
  p{margin:22px 0 0;font-size:21px;line-height:1.4;color:#A3A3A3}
  .chips{align-self:center;display:flex;flex-wrap:wrap;gap:9px;align-content:center}
  .chip{padding:8px 14px;font-size:17px;border:1.5px solid #333;border-radius:99px;background:#141414;color:#D4D4D4;white-space:nowrap}
  .chip.on{border-color:#F97316;background:rgba(249,115,22,.14);color:#F5F5F5}
  .legend{margin-top:18px;width:100%;font-size:16px;color:#A3A3A3}.legend i{display:inline-block;width:12px;height:12px;border-radius:3px;background:#F97316;margin-right:8px;vertical-align:-1px}
  .foot{position:absolute;left:64px;right:64px;bottom:30px;font-size:15px;color:#737373}
</style></head><body><div class="wrap"><div><div class="brand">Data Center <b>Atlas</b> · Quiz</div>
<div class="kicker">HOW FOREIGN IS YOUR INTERNET?</div><h1>Who owns the UK data centres behind your apps?</h1>
<p>Pick the services you use. See which cloud providers they run on, and who owns those providers’ UK sites.</p></div>
<div class="chips">${chips}<div class="legend"><i></i>${onAws} of ${counted.length} counted services run on AWS: ${aws.sites.length} UK sites in the Atlas, owned by ${escape(awsOwner.owner)} (${escape(awsOwner.ownerCountry)})</div></div></div>
<div class="foot">Every link has a public source · Companies House (OGL v3.0) ownership · services researched ${escape(data.retrieved)}</div></body></html>`;

const dir = mkdtempSync(path.join(tmpdir(), "atlas-quiz-og-"));
mkdirSync("public/og", { recursive: true });
try {
  const file = path.join(dir, "quiz.html");
  writeFileSync(file, html);
  execFileSync(chrome, ["--headless=new", "--hide-scrollbars", "--no-first-run", `--user-data-dir=${path.join(dir, "profile")}`,
    "--window-size=1200,630", "--force-device-scale-factor=1", `--screenshot=${path.resolve("public/og/quiz.png")}`, `file://${file}`], { stdio: "ignore" });
  console.log("public/og/quiz.png");
} finally { rmSync(dir, { recursive: true, force: true }); }
