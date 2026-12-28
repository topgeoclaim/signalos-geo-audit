/* eslint-disable @next/next/no-img-element -- agency logos come from any host, so the image optimizer cannot be used */
import { useEffect, useState } from "react";
import type { Agency } from "@/components/AuditForm";
import { ByoKeySummary } from "@/components/ByoKeySummary";
import { Ruler } from "@/components/Ruler";
import type { AuditReport } from "@/lib/scanner";
import type { Grade, Pillar, Status } from "@/lib/scoring";

const VERDICTS: Record<Grade, string> = {
  A: "AI search can reach this page and read it clearly.",
  B: "The foundations are sound, with a few gaps to close.",
  C: "AI search can read parts of this page but misses useful signals.",
  D: "Important signals are missing or hard to read.",
  F: "AI search has very little to work with on this page.",
};

const STATUS: Record<Status, { label: string; mark: string; color: string }> = {
  pass: { label: "Pass", mark: "✓", color: "text-pass" },
  warn: { label: "Improve", mark: "!", color: "text-warn" },
  fail: { label: "Fail", mark: "✕", color: "text-fail" },
};

const ACCESS_COLOR = { Allowed: "text-pass", Blocked: "text-fail", Unspecified: "text-muted" };
const BUTTON = "h-11 cursor-pointer border border-ink px-4 font-semibold hover:bg-ink hover:text-white";

/** Only web and mail links are allowed, so a typed value can never run as script. */
export function contactHref(value: string): string | null {
  const text = value.trim();
  if (/^(https?:\/\/|mailto:)/i.test(text)) return text;
  if (/^[^\s@:/]+@[^\s@:/]+$/.test(text)) return `mailto:${text}`;
  return /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text) ? `https://${text}` : null;
}

function Masthead({ agency }: { agency: Agency }) {
  const [brokenLogo, setBrokenLogo] = useState("");
  const name = agency.name.trim();
  const logo = agency.logoUrl.trim();
  if (!name) return <p className="font-bold">SignalOS GEO Audit</p>;
  const href = contactHref(agency.contact);
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        {/^https:\/\//i.test(logo) && logo !== brokenLogo && (
          <img src={logo} alt="" referrerPolicy="no-referrer" onError={() => setBrokenLogo(logo)} className="h-12 max-w-48 object-contain" />
        )}
        <p className="text-lg font-bold">{name}</p>
        {logo && (logo === brokenLogo || !/^https:\/\//i.test(logo)) && (
          <p role="status" className="text-sm text-fail print:hidden">The logo did not load. Use a public https:// image address.</p>
        )}
      </div>
      {href && <a href={href} className="font-semibold text-pass underline underline-offset-2">{agency.contact.trim()}</a>}
    </div>
  );
}

function BotTable({ bots }: { bots: AuditReport["bots"] }) {
  const tiers = [...new Set(bots.map((b) => b.tier))];
  return (
    <div className="mt-5 grid gap-6 bg-lichen p-5 sm:grid-cols-3 print:grid-cols-3">
      {tiers.map((tier) => (
        <div key={tier}>
          <h4 className="font-bold">{tier}</h4>
          <dl className="mt-2 grid gap-1 text-sm">
            {bots.filter((b) => b.tier === tier).map(({ bot, access }) => (
              <div key={bot} className="flex justify-between gap-3">
                <dt>{bot}</dt>
                <dd className={`font-semibold ${ACCESS_COLOR[access]}`}>{access}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

function PillarCard({ pillar, bots }: { pillar: Pillar; bots?: AuditReport["bots"] }) {
  return (
    <section className="border-t-4 border-ink pt-4 print:break-inside-avoid">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="text-xl font-bold">{pillar.name}</h3>
        <p className="shrink-0 text-xl font-bold">{pillar.score} / {pillar.max}</p>
      </div>
      {bots && <BotTable bots={bots} />}
      <ul className="mt-3">
        {pillar.checks.map(({ id, label, status, points, max, detail }) => (
          <li key={id} className="grid grid-cols-[5.5rem_1fr_auto] gap-x-3 border-b border-line py-2.5 last:border-0 print:break-inside-avoid print:py-1.5">
            <p className={`font-semibold ${STATUS[status].color}`}><span aria-hidden>{STATUS[status].mark}</span> {STATUS[status].label}</p>
            <div className="min-w-0">
              <p className="font-semibold">{label}</p>
              <p className="text-sm break-words text-muted">{detail}</p>
            </div>
            <p className="text-sm">{points} / {max}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function LlmsDraft({ draft }: { draft: string }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(draft);
      setMessage("Copied.");
    } catch {
      setMessage("Copying is blocked in this browser. Select the text instead.");
    }
  }
  return (
    <section className="mt-14 print:mt-8 print:break-inside-avoid">
      <h3 className="text-2xl font-bold">Starter llms.txt</h3>
      <p className="mt-2 max-w-2xl text-muted">Built from this page&apos;s own title, description and links. Check every line, then publish it at /llms.txt.</p>
      <pre className="mt-4 bg-lichen p-5 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{draft}</pre>
      <div className="mt-3 flex items-center gap-4 print:hidden">
        <button onClick={copy} className={BUTTON}>Copy llms.txt</button>
        <p role="status">{message}</p>
      </div>
    </section>
  );
}

export function ScoreReport({ report, agency }: { report: AuditReport; agency: Agency }) {
  const host = new URL(report.finalUrl).hostname;
  const brand = agency.name.trim() || "SignalOS GEO Audit";

  // Browsers use the page title as the PDF file name and print header.
  useEffect(() => {
    const previous = document.title;
    document.title = `${brand}: AI search readiness of ${host}`;
    return () => {
      document.title = previous;
    };
  }, [brand, host]);

  return (
    <article className="mt-14 print:mt-0" aria-label="Audit report">
      <Masthead agency={agency} />
      <div className="mt-6 flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">
          <h2 className="text-3xl font-extrabold tracking-tight break-words sm:text-4xl">AI search readiness of {host}</h2>
          <p className="mt-2 text-muted [overflow-wrap:anywhere]">
            {report.finalUrl} on {new Date(report.scannedAt).toLocaleDateString("en", { dateStyle: "long" })}
          </p>
        </div>
        <button onClick={() => window.print()} className={`${BUTTON} print:hidden`}>Print or save as PDF</button>
      </div>

      <div className="mt-10 flex flex-wrap items-end gap-x-6 gap-y-2 print:mt-6">
        <p className="text-8xl leading-none font-extrabold tracking-tighter">{report.overallScore}</p>
        <div className="pb-1">
          <p className="text-2xl font-bold">out of 100, grade {report.grade}</p>
          <p className="mt-1 text-lg text-muted">{VERDICTS[report.grade]}</p>
        </div>
      </div>
      <Ruler parts={report.pillars} />

      {report.notices.length > 0 && (
        <ul className="mt-8 grid gap-1 border-l-4 border-warn pl-4">
          {report.notices.map((notice) => <li key={notice}>{notice}</li>)}
        </ul>
      )}

      {report.topFixes.length > 0 && (
        <section className="mt-14 print:mt-8">
          <h3 className="text-2xl font-bold">Fix these first</h3>
          <p className="mt-2 text-muted">Ordered by points gained for the effort.</p>
          <ol className="mt-4">
            {report.topFixes.map(({ id, label, action, effort, pointsAvailable }, index) => (
              <li key={id} className="grid grid-cols-[2rem_1fr] gap-x-2 border-b border-line py-4 sm:grid-cols-[2rem_1fr_9rem] print:grid-cols-[2rem_1fr_9rem] print:break-inside-avoid print:py-2">
                <p className="text-xl font-bold">{index + 1}</p>
                <div>
                  <p className="font-bold">{label}</p>
                  <p>{action}</p>
                </div>
                <p className="col-start-2 text-sm text-muted sm:col-start-3 sm:text-right print:col-start-3 print:text-right">
                  Up to {pointsAvailable} points<br />{effort} effort
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="mt-14 grid gap-10 print:mt-8 print:gap-6">
        {report.pillars.map((pillar) => <PillarCard key={pillar.id} pillar={pillar} bots={pillar.id === "crawlers" ? report.bots : undefined} />)}
      </div>

      <LlmsDraft draft={report.generatedLlmsTxtDraft} />
      <ByoKeySummary report={report} />

      <details className="mt-10 print:hidden">
        <summary className="w-fit cursor-pointer font-semibold text-pass underline underline-offset-4">Show the raw evidence</summary>
        <pre className="mt-4 max-h-96 overflow-auto bg-lichen p-5 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{JSON.stringify(report.evidence, null, 2)}</pre>
      </details>

      <p className="mt-10 max-w-3xl text-sm text-muted print:mt-6">
        This report covers one public page and its site files at one point in time. It measures technical readiness. It does not predict or guarantee AI citations, rankings or listings.
      </p>
    </article>
  );
}
