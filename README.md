# SignalOS GEO Audit

**Open-source GEO & AI Search Readiness Audit. Deploy to Vercel in 1 click or install as an Agent Skill.**

[![License: MIT](https://img.shields.io/badge/license-MIT-0a6b49)](./LICENSE)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Ftopgeoclaim%2Fsignalos-geo-audit&project-name=signalos-geo-audit&repository-name=signalos-geo-audit)

Enter a public web address. You get a score out of 100, the five fixes that matter most and a starter `llms.txt`. There is no login, no database, no required environment variable and no AI call on the server.

## What it checks

| Pillar | Points | What is inspected |
| --- | ---: | --- |
| AI crawler access | 25 | `robots.txt` rules for 11 crawlers in three groups: live AI search, standard search and AI training |
| Discovery files | 15 | `/llms.txt`, `/llms-full.txt` and the XML sitemap |
| Entities and schema | 20 | Valid JSON-LD, key schema.org types and `sameAs` authority links |
| Citable content | 25 | Headings, 40 to 120 word answers, FAQs, lists, tables, visible facts and text that loads without JavaScript |
| Technical basics | 15 | Canonical, title, description, sharing tags, HTTPS, mobile viewport and response time |
| **Agency white-label** | – | Add your agency name, logo and contact link, then print or save a client report without our branding |

Grades: A from 90, B from 75, C from 60, D from 40, F below 40. The rules are fixed and public. Read [`scanner.ts`](./src/lib/scanner.ts) and [`scoring.ts`](./src/lib/scoring.ts) to see how each point is earned.

## Your own copy

On Vercel, the canonical link, sitemap and share image use your production domain automatically. On another host, set `VERCEL_PROJECT_PRODUCTION_URL` to your domain, without `https://`, when you build. If you run a copy under your own name, edit `public/llms.txt`, `src/lib/faq.ts` and the JSON-LD in `src/app/layout.tsx`, and replace `src/app/opengraph-image.png`.

## Install the Agent Skill

```sh
npx skills add topgeoclaim/signalos-geo-audit
```

Then ask Claude Code, Codex or Cursor to "run a GEO audit on example.com". The skill uses `curl` and needs no paid API. See [`SKILL.md`](./skills/geo-audit/SKILL.md).

## Run locally

You need Node.js 22.18 or later.

```sh
git clone https://github.com/topgeoclaim/signalos-geo-audit.git
cd signalos-geo-audit
npm ci
npm run dev
```

`npm test` runs the offline tests. `npm run build` and `npm run lint` check a change before you deploy it.

## Use the API

```sh
curl -X POST http://localhost:3000/api/audit \
  -H "Content-Type: application/json" \
  -d '{"url":"https://topgeoclaim.com"}'
```

The JSON has `overallScore`, `grade`, `pillars`, `bots`, `topFixes`, `evidence`, `notices` and `generatedLlmsTxtDraft`. Errors come back as `{"error": "..."}`. An internal or malformed address returns HTTP 400.

## Optional AI summary

The report can add a plain-English summary with your own Anthropic API key. Your browser sends the findings and the key straight to the provider, which bills your account. The key stays in the open tab. This app's server never receives, logs or stores it.

## Safety and limits

- Only public `http` and `https` addresses on standard ports are fetched. Private, loopback, link-local and cloud-metadata ranges are blocked on the first request, on every redirect and at connection time.
- Each audit stops after 8 seconds and reads at most 2 MB per file.
- The built-in limit of 30 audits a minute applies to each server instance. Add a firewall rule at your host if a public copy gets heavy traffic.
- One page is audited, as served, without running JavaScript. A firewall that blocks crawlers by other means does not show up in `robots.txt`.
- `Google-Extended` and `Applebot-Extended` are permission tokens in `robots.txt`, not separate crawlers.
- `llms.txt` is a proposed convention. Support differs between AI services.

The score describes technical readiness. It does not predict or guarantee AI citations, rankings or listings.

## Managed help

Need ongoing monthly GEO execution and verified publishing, or white-label fulfillment for your agency? See [topgeoclaim.com](https://topgeoclaim.com).

## License

[MIT](./LICENSE)
