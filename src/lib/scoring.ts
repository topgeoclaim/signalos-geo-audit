export type Status = "pass" | "warn" | "fail";
export type Effort = "Low" | "Medium" | "High";
export type Grade = "A" | "B" | "C" | "D" | "F";

export interface Check {
  id: string;
  label: string;
  status: Status;
  points: number;
  max: number;
  detail: string;
  fix: string;
  effort: Effort;
}

export interface Pillar {
  id: string;
  name: string;
  score: number;
  max: number;
  checks: Check[];
}

export interface TopFix {
  id: string;
  label: string;
  action: string;
  pillar: string;
  effort: Effort;
  pointsAvailable: number;
}

/** Weights are public and add up to 100. */
export const PILLARS = [
  { id: "crawlers", name: "AI crawler access", max: 25, summary: "Whether robots.txt lets AI and search crawlers in" },
  { id: "discovery", name: "Discovery files", max: 15, summary: "llms.txt, llms-full.txt and the sitemap" },
  { id: "schema", name: "Entities and schema", max: 20, summary: "JSON-LD that says who you are, with authority links" },
  { id: "citability", name: "Citable content", max: 25, summary: "Headings, short answers, FAQs, tables and facts" },
  { id: "hygiene", name: "Technical basics", max: 15, summary: "Titles, canonical, HTTPS, mobile and speed" },
] as const;

export type PillarId = (typeof PILLARS)[number]["id"];

const TOP_FIX_COUNT = 5;
const EFFORT_COST: Record<Effort, number> = { Low: 1, Medium: 2, High: 3 };
const GRADES: [number, Grade][] = [[90, "A"], [75, "B"], [60, "C"], [40, "D"], [0, "F"]];

/** `ratio` is how much of the check was met, from 0 to 1. */
export function check(id: string, label: string, max: number, ratio: number, detail: string, fix: string, effort: Effort): Check {
  return { id, label, max, points: Math.floor(max * ratio + 1e-9), status: ratio >= 1 ? "pass" : ratio > 0 ? "warn" : "fail", detail, fix, effort };
}

export function gradeFor(score: number): Grade {
  return GRADES.find(([min]) => score >= min)![1];
}

export function score(checks: Record<PillarId, Check[]>) {
  const pillars: Pillar[] = PILLARS.map(({ id, name, max }) => ({
    id,
    name,
    max,
    score: checks[id].reduce((sum, c) => sum + c.points, 0),
    checks: checks[id],
  }));
  const overallScore = pillars.reduce((sum, p) => sum + p.score, 0);
  const topFixes: TopFix[] = pillars
    .flatMap((p) => p.checks.filter((c) => c.points < c.max).map((c) => ({
      id: c.id,
      label: c.label,
      action: c.fix,
      pillar: p.name,
      effort: c.effort,
      pointsAvailable: c.max - c.points,
    })))
    .sort((a, b) => b.pointsAvailable / EFFORT_COST[b.effort] - a.pointsAvailable / EFFORT_COST[a.effort] || b.pointsAvailable - a.pointsAvailable)
    .slice(0, TOP_FIX_COUNT);
  return { overallScore, grade: gradeFor(overallScore), pillars, topFixes };
}
