"use client";

import { useState } from "react";
import { AuditForm, type Agency } from "@/components/AuditForm";
import { Faq } from "@/components/Faq";
import { ManagedCtaFooter } from "@/components/ManagedCtaFooter";
import { Ruler } from "@/components/Ruler";
import { ScoreReport } from "@/components/ScoreReport";
import type { AuditReport } from "@/lib/scanner";
import { PILLARS } from "@/lib/scoring";

async function requestAudit(url: string): Promise<AuditReport> {
  const res = await fetch("/api/audit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new Error(body?.error ?? "The audit could not run. Try again in a moment.");
  return body;
}

export default function Home() {
  const [agency, setAgency] = useState<Agency>({ name: "", logoUrl: "", contact: "" });
  const [report, setReport] = useState<AuditReport | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(url: string) {
    setBusy(true);
    setError("");
    setReport(null);
    try {
      setReport(await requestAudit(url));
    } catch (cause) {
      setError(cause instanceof TypeError ? "No connection to the audit service. Check your network and try again." : (cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-5 sm:px-8 print:max-w-none print:px-0">
      <header className="pt-10 print:hidden">
        <p className="font-bold">SignalOS GEO Audit</p>
        <h1 className="mt-10 max-w-3xl text-4xl font-extrabold tracking-tight text-balance sm:text-6xl">See what AI search can read on your site</h1>
        <p className="mt-5 max-w-xl text-lg text-muted">
          Enter a web address to get a score out of 100, the five fixes that matter most and a starter llms.txt file.
        </p>
        <AuditForm agency={agency} onAgencyChange={setAgency} onRun={run} busy={busy} />
        <p role="alert" className="mt-4 max-w-xl font-medium text-fail empty:hidden">{error}</p>
      </header>
      <main>
        {report ? (
          <ScoreReport key={report.scannedAt} report={report} agency={agency} />
        ) : (
          <>
            <section className="mt-16 print:hidden" aria-label="How the score is built">
              <h2 className="text-xl font-bold">How the 100 points are shared</h2>
              <Ruler parts={PILLARS.map(({ id, name, max, summary }) => ({ id, name, max, note: summary }))} />
            </section>
            <Faq />
          </>
        )}
      </main>
      <ManagedCtaFooter hideInPrint={Boolean(agency.name.trim())} />
    </div>
  );
}
