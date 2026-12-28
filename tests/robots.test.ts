import assert from "node:assert/strict";
import { test } from "node:test";
import { accessFor, matchesPath, parseRobots } from "../src/lib/robots.ts";

test("classifies allowed, blocked and unspecified crawlers", () => {
  const robots = parseRobots("User-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: Googlebot\nDisallow:\n");
  assert.equal(accessFor(robots, "GPTBot", "/"), "Blocked");
  assert.equal(accessFor(robots, "CCBot", "/a"), "Blocked");
  assert.equal(accessFor(robots, "Googlebot", "/"), "Allowed");
  assert.equal(accessFor(robots, "PerplexityBot", "/"), "Unspecified");
});

test("a named group replaces the wildcard group", () => {
  const robots = parseRobots("User-agent: *\nDisallow: /\nUser-agent: Bingbot # note\nAllow: /\nSitemap: https://a.example/s.xml");
  assert.equal(accessFor(robots, "Bingbot", "/"), "Allowed");
  assert.equal(accessFor(robots, "ClaudeBot", "/"), "Blocked");
  assert.deepEqual(robots.sitemaps, ["https://a.example/s.xml"]);
});

test("the longest rule wins and Allow wins a tie", () => {
  const robots = parseRobots("User-agent: *\nDisallow: /shop\nAllow: /shop/open\nDisallow: /tie\nAllow: /tie");
  assert.equal(accessFor(robots, "GPTBot", "/shop/x"), "Blocked");
  assert.equal(accessFor(robots, "GPTBot", "/shop/open/1"), "Allowed");
  assert.equal(accessFor(robots, "GPTBot", "/tie"), "Allowed");
});

test("matches wildcards and end anchors without backtracking", () => {
  assert.ok(matchesPath("/*.pdf$", "/a/b.pdf"));
  assert.ok(!matchesPath("/*.pdf$", "/a/b.pdf?x=1"));
  assert.ok(!matchesPath("/a*a$", "/a"));
  assert.ok(matchesPath("/a$", "/a"));
  assert.ok(!matchesPath("/a$", "/ab"));
  const started = performance.now();
  assert.ok(!matchesPath(`/${"*a".repeat(500)}*b`, `/${"a".repeat(2000)}`));
  assert.ok(performance.now() - started < 200);
});
