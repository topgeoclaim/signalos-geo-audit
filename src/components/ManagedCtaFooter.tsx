const link = "font-semibold text-pass underline underline-offset-2";

export function ManagedCtaFooter({ hideInPrint }: { hideInPrint: boolean }) {
  return (
    <footer className={`mt-20 border-t border-line py-8 text-sm text-muted print:mt-8 print:py-4 ${hideInPrint ? "print:hidden" : ""}`}>
      <p className="max-w-2xl">
        Need ongoing monthly GEO execution &amp; verified multi-platform publishing? Explore managed plans or agency white-label fulfillment at{" "}
        <a href="https://topgeoclaim.com" className={link}>topgeoclaim.com</a>.
      </p>
      <p className="mt-3 print:hidden">
        SignalOS GEO Audit is open source under the MIT License.{" "}
        <a href="https://github.com/topgeoclaim/signalos-geo-audit" className={link}>View the source</a>
      </p>
    </footer>
  );
}
