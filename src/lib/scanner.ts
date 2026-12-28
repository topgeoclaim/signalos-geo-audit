import { countWords, readPage, type Page } from "./page.ts";
import { accessFor, BOT_TIERS, parseRobots, type Access } from "./robots.ts";
import { check, score, type Check } from "./scoring.ts";
import { checkUrl, safeGet, TIMEOUT_MS, type SafeResponse } from "./ssrf.ts";

/** The site answered, but not with a page we can audit. */
export class UnauditablePageError extends Error {}

type Get = typeof safeGet;

const LINKED_PAGES = 10;
const ANSWER_WORDS = { min: 40, max: 120 };
const FULL_ANSWER_COUNT = 3;
const FAST_MS = 800;
const SLOW_MS = 2_000;

// shortcut: only common schema.org subtypes roll up to their parent, extend when a real page is misread.
const TYPE_PARENTS: Record<string, string> = {
  Corporation: "Organization", NGO: "Organization", EducationalOrganization: "Organization", OnlineBusiness: "Organization", OnlineStore: "Organization",
  ProfessionalService: "LocalBusiness", Store: "LocalBusiness", Restaurant: "LocalBusiness", Dentist: "LocalBusiness", LegalService: "LocalBusiness",
  FinancialService: "LocalBusiness", RealEstateAgent: "LocalBusiness", LodgingBusiness: "LocalBusiness", Hotel: "LocalBusiness", MedicalBusiness: "LocalBusiness",
  BlogPosting: "Article", NewsArticle: "Article", TechArticle: "Article",
};
const KEY_TYPES = ["Organization", "LocalBusiness", "Product", "Service", "FAQPage", "Article", "WebSite"];
const PRICE = /(?:[$€£¥₹₩]|\b(?:SGD|USD|EUR|GBP|AUD|RM|RMB|CNY|Rs\.?))\s?\d|\d\s?(?:SGD|USD|EUR|GBP|AUD|RMB|CNY|元)/;

const isHttp = (value: unknown): value is string => typeof value === "string" && /^https?:\/\//i.test(value);
const isHtml = (res: SafeResponse) => /^\s*(?:<!doctype html|<html)/i.test(res.body.slice(0, 500)) || !!res.headers["content-type"]?.includes("text/html");
const list = (values: string[]) => values.join(", ");

export function readJsonLd(blocks: string[]) {
  const types = new Set<string>();
  const sameAs = new Set<string>();
  let organizationName = "";
  let hasPostalAddress = false;
  let invalid = 0;
  for (const block of blocks) {
    let root: unknown;
    try {
      root = JSON.parse(block);
    } catch {
      invalid++;
      continue;
    }
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      if (!node || typeof node !== "object") continue;
      const record = node as Record<string, unknown>;
      for (const raw of [record["@type"]].flat()) {
        if (typeof raw !== "string") continue;
        const type = raw.replace(/^https?:\/\/schema\.org\//, "");
        const known = TYPE_PARENTS[type] ?? type;
        types.add(type);
        types.add(known);
        if (type === "PostalAddress") hasPostalAddress = true;
        if ((known === "Organization" || known === "LocalBusiness") && typeof record.name === "string") organizationName ||= record.name;
      }
      for (const link of [record.sameAs].flat()) if (isHttp(link)) sameAs.add(link);
      for (const value of Object.values(record)) if (value && typeof value === "object") stack.push(value);
    }
  }
  return { valid: blocks.length - invalid, invalid, types: [...types].sort(), sameAs: [...sameAs], organizationName, hasPostalAddress };
}

type JsonLd = ReturnType<typeof readJsonLd>;
export interface BotResult {
  bot: string;
  tier: string;
  access: Access;
}

function crawlerChecks(robots: SafeResponse | null, bots: BotResult[]): Check[] {
  // A 4xx means "no rules". A 5xx or no answer leaves crawlers guessing, and some will stay away.
  const readable = robots !== null && robots.status < 500;
  const weights = [12, 8, 5];
  const labels = ["Live AI search crawlers", "Standard search crawlers", "AI training crawlers"];
  const fixes = [
    "Allow the live AI search crawlers in robots.txt so answer engines can read this page.",
    "Allow Googlebot and Bingbot in robots.txt. AI answers often draw on their search indexes.",
    "Training crawlers are blocked. Allow them in robots.txt if you want models to learn about you, or keep the block if it is deliberate.",
  ];
  return BOT_TIERS.map(({ tier }, i) => {
    const inTier = bots.filter((b) => b.tier === tier);
    const blocked = inTier.filter((b) => b.access === "Blocked").map((b) => b.bot);
    const detail = !readable
      ? `robots.txt could not be read${robots ? ` (HTTP ${robots.status})` : ""}.`
      : blocked.length
        ? `Blocked: ${list(blocked)}.`
        : inTier.every((b) => b.access === "Unspecified")
          ? "No rule applies, so access is allowed by default."
          : `All ${inTier.length} can read this page.`;
    const fix = readable ? fixes[i] : "Make /robots.txt load reliably. While it fails, some crawlers treat the whole site as closed.";
    return check(`bots-${i}`, labels[i], weights[i], readable ? 1 - blocked.length / inTier.length : 0, detail, fix, "Low");
  });
}

const isTextFile = (res: SafeResponse | null): res is SafeResponse => res?.status === 200 && res.body.trim().length > 0 && !isHtml(res);
const describe = (res: SafeResponse | null) => (res ? `HTTP ${res.status}${res.status === 200 ? ", but not in the expected format" : ""}` : "no response");

function discoveryChecks(llms: SafeResponse | null, llmsFull: SafeResponse | null, sitemap: SafeResponse | null): Check[] {
  const hasLlms = isTextFile(llms);
  const structured = hasLlms && /^#\s+\S/m.test(llms.body) && /\[[^\]\n]+\]\([^)\n]+\)/.test(llms.body);
  const isSitemap = sitemap?.status === 200 && /<(?:\w+:)?(?:urlset|sitemapindex)[\s>]/i.test(sitemap.body);
  const entries = isSitemap ? (sitemap.body.match(/<(?:\w+:)?loc>/gi)?.length ?? 0) : 0;
  return [
    check("llms", "llms.txt", 7, structured ? 1 : hasLlms ? 0.5 : 0,
      structured ? "Found, with a title and links." : hasLlms ? "Found, but it has no title line or no Markdown links." : `Not found (${describe(llms)}).`,
      hasLlms ? "Give llms.txt a '# Name' title and Markdown links to your key pages." : "Publish /llms.txt. Start from the draft in this report.", "Low"),
    check("llms-full", "llms-full.txt", 2, isTextFile(llmsFull) ? 1 : 0,
      isTextFile(llmsFull) ? "Found." : `Not found (${describe(llmsFull)}). This file is optional.`,
      "Publish /llms-full.txt with the full text of your key pages, if you maintain documentation or long guides.", "High"),
    check("sitemap", "XML sitemap", 6, entries ? 1 : isSitemap ? 0.5 : 0,
      entries ? `Entries: ${entries}, at ${sitemap!.url}` : isSitemap ? "Found, but it lists no pages." : `Not found (${describe(sitemap)}).`,
      "Publish an XML sitemap that lists your public pages, and name it in robots.txt.", "Low"),
  ];
}

function schemaChecks(ld: JsonLd): Check[] {
  const key = KEY_TYPES.filter((type) => ld.types.includes(type));
  const hasIdentity = key.includes("Organization") || key.includes("LocalBusiness");
  const others = key.filter((type) => type !== "Organization" && type !== "LocalBusiness");
  return [
    check("jsonld", "Valid JSON-LD", 8, ld.valid ? (ld.invalid ? 0.5 : 1) : 0,
      ld.valid || ld.invalid ? `Valid blocks: ${ld.valid}. Broken blocks: ${ld.invalid}.` : "No JSON-LD in the served HTML.",
      ld.invalid ? "Fix the JSON-LD blocks that do not parse. Parsers skip a broken block entirely." : "Add a JSON-LD block that describes your business and this page.", "Medium"),
    check("entities", "Key entity types", 7, (hasIdentity ? 4 / 7 : 0) + (others.length ? 3 / 7 : 0),
      key.length ? `Found: ${list(key)}.` : "None of the key schema.org types were found.",
      hasIdentity ? "Add the schema type that matches this page, such as Service, Product, FAQPage or Article." : "Add Organization or LocalBusiness schema with your name, URL and logo.", "Medium"),
    check("sameas", "Authority links (sameAs)", 5, Math.min(ld.sameAs.length / 2, 1),
      ld.sameAs.length ? `sameAs links: ${ld.sameAs.length}.` : "No sameAs links.",
      "Add sameAs links in your Organization schema to at least two official profiles you control.", "Low"),
  ];
}

function headingFindings(page: Page) {
  const headings = page.items.filter((i) => /^h[1-3]$/.test(i.tag) && i.text);
  const levels = headings.map((h) => Number(h.tag[1]));
  return {
    headings,
    h1: levels.filter((l) => l === 1).length,
    h2: levels.filter((l) => l === 2).length,
    skips: levels.some((level, i) => level - (levels[i - 1] ?? level) > 1),
  };
}

function citabilityChecks(page: Page, ld: JsonLd, words: number): Check[] {
  const { h1, h2, skips } = headingFindings(page);
  const paragraphs = page.items.filter((i) => i.tag === "p" && i.inContent);
  const answers = paragraphs.filter((p) => {
    const count = countWords(p.text);
    return count >= ANSWER_WORDS.min && count <= ANSWER_WORDS.max;
  }).length;
  const questions = page.items.filter((i) => ["h2", "h3", "summary", "dt", "button"].includes(i.tag) && /[?？]$/.test(i.text)).length;
  const hasFaq = ld.types.includes("FAQPage") || questions >= 2;
  const structures = page.contentLists + page.contentTables;
  const anchors = {
    pricing: PRICE.test(page.text),
    location: page.hasAddress || ld.hasPostalAddress,
    positioning: paragraphs.some((p) => countWords(p.text) >= 10),
  };
  const present = Object.entries(anchors).filter(([, found]) => found).map(([name]) => name);
  const missing = Object.keys(anchors).filter((name) => !present.includes(name));
  const scriptHeavy = page.inlineScriptChars > page.text.length * 20;
  return [
    check("h1", "One clear H1", 3, h1 === 1 ? 1 : h1 ? 0.5 : 0, `H1 headings: ${h1}.`,
      "Use exactly one H1 that says what the page is about.", "Low"),
    check("headings", "Heading structure", 3, h2 >= 2 && !skips ? 1 : h2 ? 0.5 : 0,
      `H2 headings: ${h2}.${skips ? " A heading level is skipped." : ""}`,
      "Break the page into sections with H2 headings, and do not jump from H1 to H3.", "Low"),
    check("answers", "Short answer paragraphs", 6, Math.min(answers / FULL_ANSWER_COUNT, 1),
      `Paragraphs of ${ANSWER_WORDS.min} to ${ANSWER_WORDS.max} words: ${answers}.`,
      `Write at least ${FULL_ANSWER_COUNT} self-contained paragraphs of ${ANSWER_WORDS.min} to ${ANSWER_WORDS.max} words that each answer one buyer question.`, "Medium"),
    check("faq", "Questions and answers", 4, hasFaq ? 1 : questions ? 0.5 : 0,
      `Question headings: ${questions}. FAQPage schema: ${ld.types.includes("FAQPage") ? "yes" : "no"}.`,
      "Add an FAQ section that uses your customers' real questions as headings.", "Medium"),
    check("structures", "Lists and tables", 3, structures >= 2 ? 1 : structures ? 0.5 : 0,
      `In the main content, lists: ${page.contentLists}, tables: ${page.contentTables}.`,
      "Put comparisons, steps and specifications in real HTML lists or tables.", "Low"),
    check("facts", "Visible facts", 3, present.length / 3,
      `Found: ${list(present) || "none"}.${missing.length ? ` Missing: ${list(missing)}.` : ""}`,
      `State these facts in plain text on the page: ${list(missing)}.`, "Low"),
    check("raw-text", "Readable without JavaScript", 3, words < 50 ? 0 : words < 150 || scriptHeavy ? 0.5 : 1,
      `Words in the served HTML: ${words}.${scriptHeavy ? " Inline script far outweighs the text." : ""}`,
      "Render the main text on the server. Many crawlers do not run JavaScript.", "High"),
  ];
}

function hygieneChecks(res: SafeResponse, page: Page, title: string, insecure: SafeResponse | null): Check[] {
  const { meta } = page;
  const description = meta.description ?? "";
  const social = [meta["og:title"], meta["og:description"], meta["og:image"] || meta["twitter:image"]].filter(Boolean).length;
  const isHttps = res.url.startsWith("https:");
  const staysInsecure = insecure !== null && !/^https:/i.test(insecure.headers.location ?? "");
  return [
    check("canonical", "Canonical URL", 3, page.canonical ? 1 : 0, page.canonical || "No canonical link.",
      "Add a canonical link so copies of this page count as one source.", "Low"),
    check("title", "Page title", 2, title.length >= 5 && title.length <= 70 ? 1 : title ? 0.5 : 0,
      title ? `${title.length} characters: ${title}` : "No title.", "Write a title of up to 70 characters that names you and what you do.", "Low"),
    check("description", "Meta description", 2, description.length >= 30 && description.length <= 170 ? 1 : description ? 0.5 : 0,
      description ? `${description.length} characters.` : "No meta description.", "Write a meta description of 30 to 170 characters.", "Low"),
    check("social", "Sharing tags", 2, social / 3, `${social} of 3 found (title, description, image).`,
      "Add OpenGraph title, description and image tags.", "Low"),
    check("https", "HTTPS", 3, !isHttps ? 0 : staysInsecure ? 0.5 : 1,
      !isHttps ? "The page is served over HTTP." : staysInsecure ? "HTTPS works, but the HTTP address does not redirect to it." : insecure ? "HTTP redirects to HTTPS." : "HTTPS works. The HTTP address did not answer.",
      "Serve the site over HTTPS and redirect every HTTP address to it.", "Medium"),
    check("viewport", "Mobile viewport", 1, meta.viewport ? 1 : 0, meta.viewport || "No viewport tag.", "Add a mobile viewport meta tag.", "Low"),
    check("latency", "Server response time", 2, res.latencyMs <= FAST_MS ? 1 : res.latencyMs <= SLOW_MS ? 0.5 : 0,
      `${res.latencyMs} ms to first response, measured once from this server.`, "Cache the page or move it closer to visitors so it responds in under 0.8 seconds.", "High"),
  ];
}

const oneLine = (text: string) => text.replace(/[\r\n[\]()<>]+/g, " ").replace(/\s+/g, " ").trim();

function draftLlmsTxt(pageUrl: URL, page: Page, title: string, ld: JsonLd): string {
  const name = oneLine(ld.organizationName || page.meta["og:site_name"] || title || pageUrl.hostname);
  const summary = oneLine(page.meta.description || page.meta["og:description"] || "") || "Add one sentence that says what you do, for whom and where.";
  const links = new Map<string, string>();
  for (const { tag, href, text } of page.items) {
    if (tag !== "a" || !href || !URL.canParse(href, pageUrl) || links.size >= LINKED_PAGES) continue;
    const url = new URL(href, pageUrl);
    url.hash = "";
    const label = oneLine(text);
    if (url.origin === pageUrl.origin && url.pathname !== pageUrl.pathname && label.length > 1 && label.length <= 80 && !links.has(url.href)) links.set(url.href, label);
  }
  const pages = [...links].map(([url, label]) => `- [${label}](${url})`);
  return [`# ${name}`, "", `> ${summary}`, "", "## Key pages", "", `- [Home](${pageUrl.origin}/)`, ...pages, ""].join("\n");
}

/** Runs the whole audit inside one deadline. `get` is replaceable so tests can run offline. */
export async function scan(input: string, get: Get = safeGet, signal: AbortSignal = AbortSignal.timeout(TIMEOUT_MS)) {
  const hasScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(input);
  const target = checkUrl(hasScheme ? input : `https://${input}`).href;
  const res = await get(target, signal);
  if (res.status < 200 || res.status >= 300) {
    throw new UnauditablePageError(`The site answered our checker with HTTP ${res.status}. It may block automated visits, or the page may not exist.`);
  }
  if (!isHtml(res)) throw new UnauditablePageError("That address is not a web page. Enter the address of an HTML page.");

  const pageUrl = new URL(res.url);
  const notices: string[] = [];
  const probe = async (path: string, options?: { follow: boolean }) => {
    try {
      return await get(new URL(path, pageUrl.origin).href, signal, options);
    } catch {
      if (options?.follow !== false) notices.push(`${path} did not answer in time or could not be reached, so it scored zero. Run the audit again to confirm.`);
      return null;
    }
  };
  const [robotsRes, llms, llmsFull, defaultSitemap, insecure] = await Promise.all([
    probe("/robots.txt"),
    probe("/llms.txt"),
    probe("/llms-full.txt"),
    probe("/sitemap.xml"),
    probe(`http://${pageUrl.host}/`, { follow: false }),
  ]);
  const robots = parseRobots(robotsRes?.status === 200 && !isHtml(robotsRes) ? robotsRes.body : "");
  const declared = robots.sitemaps.find(isHttp);
  const sitemap = defaultSitemap?.status !== 200 && declared ? await probe(declared) : defaultSitemap;

  const page = readPage(res.body);
  const title = page.items.find((i) => i.tag === "title")?.text ?? "";
  const ld = readJsonLd(page.jsonLd);
  const words = countWords(page.text);
  const bots: BotResult[] = BOT_TIERS.flatMap(({ tier, bots }) =>
    bots.map((bot) => ({ bot, tier, access: accessFor(robots, bot, pageUrl.pathname + pageUrl.search) })),
  );
  if (res.truncated) notices.push("This page is larger than 2 MB. Only the first 2 MB was checked.");

  return {
    url: target,
    finalUrl: res.url,
    scannedAt: new Date().toISOString(),
    ...score({
      crawlers: crawlerChecks(robotsRes, bots),
      discovery: discoveryChecks(llms, llmsFull, sitemap),
      schema: schemaChecks(ld),
      citability: citabilityChecks(page, ld, words),
      hygiene: hygieneChecks(res, page, title, insecure),
    }),
    bots,
    evidence: {
      robotsStatus: robotsRes?.status ?? null,
      llmsStatus: llms?.status ?? null,
      llmsFullStatus: llmsFull?.status ?? null,
      sitemapStatus: sitemap?.status ?? null,
      schemaTypes: ld.types,
      sameAs: ld.sameAs,
      headings: headingFindings(page).headings.slice(0, 40).map((h) => `${h.tag.toUpperCase()}: ${h.text.slice(0, 160)}`),
      title,
      metaDescription: page.meta.description ?? "",
      canonical: page.canonical,
      wordCount: words,
      latencyMs: res.latencyMs,
    },
    notices,
    generatedLlmsTxtDraft: draftLlmsTxt(pageUrl, page, title, ld),
  };
}

export type AuditReport = Awaited<ReturnType<typeof scan>>;
