export type Access = "Allowed" | "Blocked" | "Unspecified";

export const BOT_TIERS = [
  { tier: "Live AI search", bots: ["OAI-SearchBot", "PerplexityBot", "Applebot-Extended", "Claude-SearchBot"] },
  { tier: "Standard search", bots: ["Googlebot", "Bingbot"] },
  { tier: "AI training", bots: ["GPTBot", "ClaudeBot", "Google-Extended", "CCBot", "Bytespider"] },
] as const;

interface Rule {
  allow: boolean;
  pattern: string;
}

export interface Robots {
  groups: Map<string, Rule[]>;
  sitemaps: string[];
}

export function parseRobots(text: string): Robots {
  const groups = new Map<string, Rule[]>();
  const sitemaps: string[] = [];
  let agents: string[] = [];
  let readingAgents = false;
  for (const line of text.split(/\r\n|\r|\n/)) {
    const [, key, value] = line.split("#", 1)[0].match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i) ?? [];
    if (!key) continue;
    const field = key.toLowerCase();
    if (field === "sitemap") sitemaps.push(value);
    if (field === "user-agent") {
      if (!readingAgents) agents = [];
      readingAgents = true;
      const agent = value.split("/", 1)[0].toLowerCase();
      agents.push(agent);
      if (!groups.has(agent)) groups.set(agent, []);
    }
    if (field === "allow" || field === "disallow") {
      readingAgents = false;
      // An empty Disallow means "nothing is blocked", so it adds no rule.
      if (value) for (const agent of agents) groups.get(agent)!.push({ allow: field === "allow", pattern: value });
    }
  }
  return { groups, sitemaps };
}

/** RFC 9309 path match: `*` is a wildcard and a final `$` anchors the end. No regular expressions, so no backtracking. */
export function matchesPath(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const parts = (anchored ? pattern.slice(0, -1) : pattern).split("*");
  if (!path.startsWith(parts[0])) return false;
  let position = parts[0].length;
  if (parts.length === 1) return !anchored || position === path.length;
  const last = parts.length - 1;
  for (let i = 1; i < last; i++) {
    const found = path.indexOf(parts[i], position);
    if (found < 0) return false;
    position = found + parts[i].length;
  }
  if (anchored) return path.length - parts[last].length >= position && path.endsWith(parts[last]);
  return path.indexOf(parts[last], position) >= 0;
}

/** The longest matching rule wins, and Allow wins a tie. No group for the bot or `*` means Unspecified. */
export function accessFor(robots: Robots, bot: string, path: string): Access {
  const rules = robots.groups.get(bot.toLowerCase()) ?? robots.groups.get("*");
  if (!rules) return "Unspecified";
  const winner = rules
    .filter((rule) => matchesPath(rule.pattern, path))
    .sort((a, b) => b.pattern.length - a.pattern.length || Number(b.allow) - Number(a.allow))[0];
  return !winner || winner.allow ? "Allowed" : "Blocked";
}
