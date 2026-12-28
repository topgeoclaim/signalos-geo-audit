export interface Agency {
  name: string;
  logoUrl: string;
  contact: string;
}

interface Props {
  agency: Agency;
  onAgencyChange: (agency: Agency) => void;
  onRun: (url: string) => void;
  busy: boolean;
}

const AGENCY_FIELDS: { key: keyof Agency; label: string; placeholder: string; type: string }[] = [
  { key: "name", label: "Agency name", placeholder: "Northside Digital", type: "text" },
  { key: "logoUrl", label: "Logo address", placeholder: "https://agency.example/logo.png", type: "url" },
  { key: "contact", label: "Contact link or email", placeholder: "hello@agency.example", type: "text" },
];

const FIELD = "w-full border border-muted bg-white px-3 placeholder:text-muted/70";

export function AuditForm({ agency, onAgencyChange, onRun, busy }: Props) {
  return (
    <div className="mt-8 max-w-3xl">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onRun(String(new FormData(event.currentTarget).get("url")));
        }}
      >
        <label htmlFor="url" className="font-semibold">Web address</label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <input id="url" name="url" required inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="yourcompany.com" className={`${FIELD} h-14 text-lg`} />
          <button disabled={busy} className="h-14 shrink-0 cursor-pointer bg-pass px-7 text-lg font-bold text-white hover:bg-ink disabled:cursor-wait disabled:bg-muted">
            {busy ? "Reading the site…" : "Run GEO Audit"}
          </button>
        </div>
      </form>
      <details className="mt-5">
        <summary className="w-fit cursor-pointer font-semibold text-pass underline underline-offset-4">Put your agency&apos;s name on the report</summary>
        <div className="mt-4 bg-lichen p-5">
          <div className="grid gap-4 sm:grid-cols-3">
            {AGENCY_FIELDS.map(({ key, label, placeholder, type }) => (
              <label key={key} className="text-sm font-semibold">
                {label}
                <input
                  type={type}
                  value={agency[key]}
                  onChange={(event) => onAgencyChange({ ...agency, [key]: event.target.value })}
                  placeholder={placeholder}
                  className={`${FIELD} mt-1 h-11 font-normal`}
                />
              </label>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted">
            Once you add a name, the report and its PDF carry your branding instead of ours. These details stay in this browser tab.
          </p>
          <p className="mt-2 text-sm">
            Need the fixes done for your clients too?{" "}
            <a href="https://topgeoclaim.com" className="font-semibold text-pass underline underline-offset-2">Agency White-Label Fulfillment Partner</a>
          </p>
        </div>
      </details>
    </div>
  );
}
