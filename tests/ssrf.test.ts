import assert from "node:assert/strict";
import dns from "node:dns";
import http from "node:http";
import { Readable } from "node:stream";
import { mock, test } from "node:test";
import zlib from "node:zlib";
import { checkUrl, guardedLookup, isPublicIp, MAX_BODY_BYTES, readBody, safeGet, UnsafeUrlError } from "../src/lib/ssrf.ts";

const fakeResponse = (body: Buffer, headers: http.IncomingHttpHeaders = {}, statusCode = 200) =>
  Object.assign(Readable.from([body]), { headers, statusCode }) as unknown as http.IncomingMessage;

test("blocks private, loopback, link-local, metadata and mapped addresses", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.100.100.200", "168.63.129.16", "0.0.0.0", "::1", "::", "fe80::1", "fd00:ec2::254", "::ffff:127.0.0.1", "64:ff9b::7f00:1", "2002:7f00:1::"]) {
    assert.equal(isPublicIp(ip), false, ip);
  }
  for (const ip of ["1.1.1.1", "8.8.8.8", "2606:4700:4700::1111"]) assert.equal(isPublicIp(ip), true, ip);
});

test("rejects unsafe URLs, including disguised loopback spellings", () => {
  for (const url of ["http://127.0.0.1", "http://169.254.169.254/latest/meta-data/", "http://2130706433", "http://0x7f.1", "http://0177.0.0.1", "http://[::1]/", "http://[::ffff:7f00:1]/", "ftp://example.com", "file:///etc/passwd", "https://user:pw@example.com", "https://example.com:8443", "not a url"]) {
    assert.throws(() => checkUrl(url), UnsafeUrlError, url);
  }
  assert.equal(checkUrl("https://example.com/a#b").href, "https://example.com/a");
});

test("rejects a hostname when any of its DNS answers is private", async (t) => {
  t.mock.method(dns, "lookup", ((_host: string, _options: unknown, done: (e: null, a: dns.LookupAddress[]) => void) =>
    done(null, [{ address: "1.1.1.1", family: 4 }, { address: "10.0.0.5", family: 4 }])) as unknown as typeof dns.lookup);
  const error = await new Promise((resolve) => guardedLookup("rebind.example", { all: true }, resolve));
  assert.ok(error instanceof UnsafeUrlError);
});

test("blocks localhost through real name resolution", async () => {
  await assert.rejects(safeGet("http://localhost/", AbortSignal.timeout(5000)), UnsafeUrlError);
});

test("blocks a redirect from a public site to the metadata address", async () => {
  const get = mock.method(http, "get", ((_url: URL, _options: unknown, done: (res: http.IncomingMessage) => void) => {
    done(fakeResponse(Buffer.alloc(0), { location: "http://169.254.169.254/" }, 302));
    return { on: () => undefined };
  }) as unknown as typeof http.get);
  await assert.rejects(safeGet("http://example.com/", AbortSignal.timeout(1000)), UnsafeUrlError);
  assert.equal(get.mock.callCount(), 1);
  get.mock.restore();
});

test("caps the body at 2 MB, also after decompression", async () => {
  const plain = await readBody(fakeResponse(Buffer.alloc(MAX_BODY_BYTES + 1, "a")));
  assert.deepEqual([plain.body.length, plain.truncated], [MAX_BODY_BYTES, true]);
  const bomb = await readBody(fakeResponse(zlib.gzipSync(Buffer.alloc(MAX_BODY_BYTES * 5, "a")), { "content-encoding": "gzip" }));
  assert.deepEqual([bomb.body.length, bomb.truncated], [MAX_BODY_BYTES, true]);
});

test("decodes a page that declares its charset in the markup", async () => {
  const body = Buffer.concat([Buffer.from('<meta charset="gbk">'), Buffer.from([0xd6, 0xd0])]);
  assert.match((await readBody(fakeResponse(body))).body, /中$/);
});
