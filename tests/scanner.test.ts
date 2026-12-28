import assert from "node:assert/strict";
import { test } from "node:test";
import { countWords, PageTooComplexError, readPage } from "../src/lib/page.ts";
import { readJsonLd, scan, UnauditablePageError } from "../src/lib/scanner.ts";
import { check, gradeFor, PILLARS, score } from "../src/lib/scoring.ts";
import type { SafeResponse } from "../src/lib/ssrf.ts";

const answer = `<p>${"Acme repairs commercial kitchen equipment for restaurants across the city every day. ".repeat(5)}</p>`;
const GOOD_PAGE = `<!doctype html><html><head><title>Acme kitchen repair</title>
<meta name="description" content="Acme repairs commercial kitchen equipment for restaurants, with fixed prices.">
<meta name="viewport" content="width=device-width"><link rel="canonical" href="https://acme.example/">
<meta property="og:title" content="Acme"><meta property="og:description" content="Repairs"><meta property="og:image" content="https://acme.example/a.png">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Dentist","name":"Acme Pte","sameAs":["https://a.example/x","https://b.example/y"]},{"@type":["WebSite","FAQPage"]}]}</script>
</head><body><nav><ul><li><a href="/pricing">Pricing</a></li><li><a href="https://other.example/">Other</a></li></ul></nav>
<main><h1>Kitchen repair</h1>${answer}<h2>What does it cost?</h2>${answer}<p>From $120 a visit.</p><h2>Where do you work?</h2>${answer}
<ul><li>Ovens</li></ul><table><tr><td>Fridge</td></tr></table><address>1 Main Street</address></main></body></html>`;

const response = (url: string, body: string, init: Partial<SafeResponse> = {}): SafeResponse => ({
  url, body, status: 200, headers: { "content-type": "text/plain" }, truncated: false, latencyMs: 100, ...init,
});
const site = (files: Record<string, Partial<SafeResponse> & { body?: string }>) => async (url: string) => {
  const file = files[url];
  if (!file) return response(url, "", { status: 404 });
  return response(url, file.body ?? "", file);
};
const html = { "content-type": "text/html" };
const goodSite = {
  "https://acme.example/": { body: GOOD_PAGE, headers: html },
  "https://acme.example/robots.txt": { body: "User-agent: *\nAllow: /" },
  "https://acme.example/llms.txt": { body: "# Acme\n\n- [Pricing](https://acme.example/pricing)" },
  "https://acme.example/llms-full.txt": { body: "# Acme\nEverything" },
  "https://acme.example/sitemap.xml": { body: "<urlset><url><loc>https://acme.example/</loc></url></urlset>" },
  "http://acme.example/": { status: 301, headers: { location: "https://acme.example/" } },
};

test("the pillar weights and every pillar's checks add up to 100", async () => {
  assert.equal(PILLARS.reduce((sum, p) => sum + p.max, 0), 100);
  const report = await scan("acme.example", site(goodSite));
  for (const pillar of report.pillars) assert.equal(pillar.checks.reduce((sum, c) => sum + c.max, 0), pillar.max, pillar.id);
});

test("a complete site scores 100 with no fixes", async () => {
  const report = await scan("acme.example", site(goodSite));
  assert.deepEqual(report.pillars.flatMap((p) => p.checks).filter((c) => c.status !== "pass"), []);
  assert.equal(report.overallScore, 100);
  assert.equal(report.grade, "A");
  assert.deepEqual(report.topFixes, []);
  assert.match(report.generatedLlmsTxtDraft, /^# Acme Pte\n\n> Acme repairs/);
  assert.match(report.generatedLlmsTxtDraft, /- \[Pricing\]\(https:\/\/acme\.example\/pricing\)/);
  assert.doesNotMatch(report.generatedLlmsTxtDraft, /other\.example/);
});

test("an empty JavaScript shell scores F and gets five fixes", async () => {
  const report = await scan("https://spa.example", site({
    "https://spa.example/": { body: '<!doctype html><html><body><div id="root"></div></body></html>', headers: html },
    "https://spa.example/robots.txt": { body: "User-agent: *\nDisallow: /" },
    "http://spa.example/": {},
  }));
  assert.equal(report.grade, "F");
  assert.equal(report.topFixes.length, 5);
  assert.ok(report.bots.every((b) => b.access === "Blocked"));
});

test("an HTML error page does not count as llms.txt or a sitemap", async () => {
  const soft404 = { body: "<!doctype html><title>Not found</title>", headers: html };
  const report = await scan("acme.example", site({ ...goodSite, "https://acme.example/llms.txt": soft404, "https://acme.example/sitemap.xml": soft404 }));
  const discovery = report.pillars.find((p) => p.id === "discovery")!;
  assert.deepEqual(discovery.checks.map((c) => c.status), ["fail", "pass", "fail"]);
});

test("uses the sitemap named in robots.txt when the default one is missing", async () => {
  const files: Record<string, object> = { ...goodSite, "https://acme.example/robots.txt": { body: "Sitemap: https://acme.example/map.xml" }, "https://acme.example/map.xml": goodSite["https://acme.example/sitemap.xml"] };
  delete files["https://acme.example/sitemap.xml"];
  assert.equal((await scan("acme.example", site(files))).overallScore, 100);
});

test("a side file that fails is reported, not hidden", async () => {
  const get = site(goodSite);
  const report = await scan("acme.example", async (url) => {
    if (url.endsWith("/robots.txt")) throw new Error("reset");
    return get(url);
  });
  assert.equal(report.notices.length, 1);
  assert.equal(report.pillars[0].score, 0);
});

test("refuses error pages and files that are not HTML", async () => {
  await assert.rejects(scan("https://x.example", site({})), UnauditablePageError);
  await assert.rejects(scan("https://x.example", site({ "https://x.example/": { body: "%PDF" } })), UnauditablePageError);
});

test("counts broken JSON-LD and keeps the valid blocks", () => {
  const ld = readJsonLd(['{"@type":"https://schema.org/Product"}', "{oops}"]);
  assert.deepEqual([ld.valid, ld.invalid, ld.types], [1, 1, ["Product"]]);
});

test("reads text without scripts and keeps navigation out of the content", () => {
  const page = readPage("<title>T</title><nav><p>menu</p></nav><svg><title>icon</title></svg><script>var a = 1</script><p>Hello <a href='/b'>there</a></p>");
  assert.equal(page.items.filter((i) => i.tag === "title").length, 1);
  assert.deepEqual(page.items.filter((i) => i.tag === "p").map((p) => [p.text, p.inContent]), [["menu", false], ["Hello there", true]]);
  assert.doesNotMatch(page.text, /var a/);
});

test("stops on hostile nesting", () => {
  assert.throws(() => readPage("<div>".repeat(100_000)), PageTooComplexError);
});

test("counts Chinese words", () => {
  assert.ok(countWords("我们为餐厅维修厨房设备") >= 4);
});

test("grades at the boundaries and never rounds a partial check up to full marks", () => {
  assert.deepEqual([90, 89, 75, 60, 40, 39].map(gradeFor), ["A", "B", "B", "C", "D", "F"]);
  assert.deepEqual([check("x", "x", 3, 2 / 3, "", "", "Low").points, check("x", "x", 1, 0.5, "", "", "Low").points], [2, 0]);
});

test("orders fixes by points gained for the effort", () => {
  const checks = { crawlers: [check("hard", "", 9, 0, "", "", "High"), check("easy", "", 4, 0, "", "", "Low")], discovery: [], schema: [], citability: [], hygiene: [] };
  assert.deepEqual(score(checks).topFixes.map((f) => f.id), ["easy", "hard"]);
});
