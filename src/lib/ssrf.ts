import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { pipeline } from "node:stream";
import zlib from "node:zlib";

export const TIMEOUT_MS = 8_000;
export const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const MAX_URL_LENGTH = 2048;
const USER_AGENT = "SignalOS-GEO-Audit/1.0 (+https://github.com/topgeoclaim/signalos-geo-audit)";

export class UnsafeUrlError extends Error {}

const blocked = new BlockList();
for (const cidr of [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "168.63.129.16/32",
  "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24", "192.0.2.0/24", "192.31.196.0/24",
  "192.52.193.0/24", "192.88.99.0/24", "192.168.0.0/16", "192.175.48.0/24", "198.18.0.0/15",
  "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4",
  "2001::/23", "2001:db8::/32", "2002::/16", "2620:4f:8000::/48", "3fff::/20",
]) {
  const [ip, bits] = cidr.split("/");
  blocked.addSubnet(ip, Number(bits), isIP(ip) === 4 ? "ipv4" : "ipv6");
}
// Only 2000::/3 is public IPv6. This also rejects loopback, link-local, unique-local and IPv4-mapped forms.
const globalIpv6 = new BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");

export function isPublicIp(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return !blocked.check(ip, "ipv4");
  return family === 6 && globalIpv6.check(ip, "ipv6") && !blocked.check(ip, "ipv6");
}

/** Parses a URL and rejects anything that is not plain public http(s). Hostnames are checked again at connect time. */
export function checkUrl(value: string, base?: URL): URL {
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    throw new UnsafeUrlError("That is not a valid web address.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new UnsafeUrlError("Only http:// and https:// addresses can be audited.");
  if (url.port || url.username || url.password || url.href.length > MAX_URL_LENGTH) {
    throw new UnsafeUrlError("Use a plain web address without a port, username or password.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicIp(host)) throw new UnsafeUrlError("Private and internal addresses cannot be audited.");
  url.hash = "";
  return url;
}

// The socket connects to the addresses returned here, so a DNS answer cannot change between check and use.
export const guardedLookup: LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "");
    if (!addresses.length || !addresses.every((a) => isPublicIp(a.address))) {
      return callback(new UnsafeUrlError("Private and internal addresses cannot be audited."), "");
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

export interface SafeResponse {
  url: string;
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
  truncated: boolean;
  /** Time to response headers for the final request, in milliseconds. */
  latencyMs: number;
}

const decoders: Record<string, () => NodeJS.ReadWriteStream> = {
  gzip: zlib.createGunzip,
  br: zlib.createBrotliDecompress,
  deflate: zlib.createInflate,
};

/** Reads at most MAX_BODY_BYTES of decoded content, then drops the connection. */
export async function readBody(res: http.IncomingMessage): Promise<{ body: string; truncated: boolean }> {
  const decoder = decoders[res.headers["content-encoding"]?.toLowerCase() ?? ""]?.();
  const stream = decoder ? pipeline(res, decoder, () => {}) : res;
  const chunks: Buffer[] = [];
  let size = 0;
  let truncated = false;
  try {
    for await (const chunk of stream as AsyncIterable<Buffer>) {
      const room = MAX_BODY_BYTES - size;
      chunks.push(chunk.subarray(0, room));
      size += Math.min(chunk.length, room);
      if (chunk.length > room) {
        truncated = true;
        break;
      }
    }
  } finally {
    res.destroy();
  }
  const bytes = Buffer.concat(chunks);
  const charset =
    res.headers["content-type"]?.match(/charset=["']?([\w-]+)/i)?.[1] ??
    bytes.toString("latin1", 0, 1024).match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  let text: TextDecoder;
  try {
    text = new TextDecoder(charset);
  } catch {
    text = new TextDecoder();
  }
  return { body: text.decode(bytes), truncated };
}

function request(url: URL, signal: AbortSignal): Promise<{ res: http.IncomingMessage; latencyMs: number }> {
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    client
      .get(
        url,
        {
          agent: false,
          lookup: guardedLookup,
          signal,
          headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xml,text/plain;q=0.9,*/*;q=0.8", "Accept-Encoding": "gzip, br" },
        },
        (res) => resolve({ res, latencyMs: Math.round(performance.now() - started) }),
      )
      .on("error", reject);
  });
}

/** GET a public URL. Every redirect target goes through the same checks. */
export async function safeGet(input: string, signal: AbortSignal, { follow = true } = {}): Promise<SafeResponse> {
  let url = checkUrl(input);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const { res, latencyMs } = await request(url, signal);
    const status = res.statusCode ?? 0;
    const location = res.headers.location;
    if (follow && status >= 300 && status < 400 && location) {
      res.destroy();
      url = checkUrl(location, url);
      continue;
    }
    return { url: url.href, status, headers: res.headers, latencyMs, ...(await readBody(res)) };
  }
  throw new Error("Too many redirects.");
}
