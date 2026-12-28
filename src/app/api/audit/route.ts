import { PageTooComplexError } from "@/lib/page";
import { scan, UnauditablePageError } from "@/lib/scanner";
import { UnsafeUrlError } from "@/lib/ssrf";

const MAX_REQUEST_CHARS = 4096;
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 30;

// shortcut: the limit is per server instance, move it to the host's firewall if a public copy gets heavy traffic.
let recent: number[] = [];

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status: number) => reply({ error }, status);

function errorResponse(error: unknown) {
  if (error instanceof UnsafeUrlError) return fail(error.message, 400);
  if (error instanceof UnauditablePageError || error instanceof PageTooComplexError) return fail(error.message, 422);
  const { name, code } = error as { name?: string; code?: string };
  if (name === "AbortError" || name === "TimeoutError") return fail("The site took longer than 8 seconds to answer. Try again in a moment.", 504);
  if (code === "ENOTFOUND") return fail("That domain does not exist. Check the spelling.", 422);
  console.error("Audit failed:", name, code);
  return fail("The site could not be reached. Check the address, or type http:// in front if the site has no HTTPS.", 502);
}

export async function POST(request: Request) {
  const now = Date.now();
  recent = recent.filter((time) => now - time < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) return fail("Too many audits right now. Try again in a minute.", 429);
  recent = [...recent, now];

  if (Number(request.headers.get("content-length")) > MAX_REQUEST_CHARS) return fail("The request is too large.", 413);
  const body: unknown = await request.json().catch(() => null);
  const url = (body as { url?: unknown } | null)?.url;
  if (typeof url !== "string" || !url.trim()) return fail("Enter a website address.", 400);

  try {
    return reply(await scan(url.trim()));
  } catch (error) {
    return errorResponse(error);
  }
}
