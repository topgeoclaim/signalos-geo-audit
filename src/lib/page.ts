import { Parser } from "htmlparser2";

const MAX_DEPTH = 512;
const MAX_TAGS = 100_000;
const MAX_ITEM_CHARS = 2_000;
const MAX_TEXT_CHARS = 200_000;

const HIDDEN = new Set(["script", "style", "noscript", "template", "svg"]);
const CHROME = new Set(["nav", "header", "footer"]);
const CAPTURED = new Set(["title", "h1", "h2", "h3", "p", "a", "summary", "dt", "button"]);

export class PageTooComplexError extends Error {}

export interface TextItem {
  tag: string;
  text: string;
  href?: string;
  /** False inside nav, header or footer. */
  inContent: boolean;
}

export interface Page {
  items: TextItem[];
  /** Lowercased meta name/property to content. The first value wins. */
  meta: Record<string, string>;
  canonical: string;
  jsonLd: string[];
  text: string;
  contentLists: number;
  contentTables: number;
  hasAddress: boolean;
  inlineScriptChars: number;
}

const tidy = (text: string) => text.slice(0, MAX_ITEM_CHARS).replace(/\s+/g, " ").trim();

/**
 * Reads the served HTML in one pass without building a tree.
 * The limits keep hostile, deeply nested markup from tying up the function.
 */
export function readPage(html: string): Page {
  const page: Page = {
    items: [], meta: {}, canonical: "", jsonLd: [], text: "",
    contentLists: 0, contentTables: 0, hasAddress: false, inlineScriptChars: 0,
  };
  const open: { tag: string; start: number; href?: string; inContent: boolean }[] = [];
  let text = "";
  let title = "";
  let jsonLd: string | null = null;
  let inScript = false;
  let depth = 0;
  let tags = 0;
  let hidden = 0;
  let chrome = 0;

  const parser = new Parser({
    onopentag(tag, attrs) {
      if (++depth > MAX_DEPTH || ++tags > MAX_TAGS) throw new PageTooComplexError("This page has too many nested elements to audit.");
      if (tag === "script" && attrs.type?.toLowerCase().includes("ld+json")) jsonLd = "";
      if (tag === "script") inScript = true;
      if (HIDDEN.has(tag)) hidden++;
      if (CHROME.has(tag)) chrome++;
      if (tag === "meta") {
        const key = (attrs.name ?? attrs.property ?? "").toLowerCase();
        if (key && !Object.hasOwn(page.meta, key)) page.meta[key] = tidy(attrs.content ?? "");
      }
      if (tag === "link" && attrs.rel?.toLowerCase().split(/\s+/).includes("canonical")) page.canonical ||= attrs.href?.trim() ?? "";
      if (hidden) return;
      if (tag === "address") page.hasAddress = true;
      if (!chrome && (tag === "ul" || tag === "ol" || tag === "dl")) page.contentLists++;
      if (!chrome && tag === "table") page.contentTables++;
      text += " ";
      if (CAPTURED.has(tag)) open.push({ tag, start: text.length, href: attrs.href, inContent: !chrome });
    },
    ontext(value) {
      if (jsonLd !== null) jsonLd += value;
      else if (open.at(-1)?.tag === "title") title += value;
      else if (inScript) page.inlineScriptChars += value.length;
      else if (!hidden) text += value;
    },
    onclosetag(tag) {
      depth--;
      if (tag === "script" && jsonLd !== null) {
        page.jsonLd.push(jsonLd);
        jsonLd = null;
      }
      if (tag === "script") inScript = false;
      if (HIDDEN.has(tag)) hidden--;
      else if (!hidden && CAPTURED.has(tag) && open.at(-1)?.tag === tag) {
        const { start, ...item } = open.pop()!;
        const value = tidy(tag === "title" ? title : text.slice(start, start + MAX_ITEM_CHARS));
        page.items.push({ ...item, text: value });
      }
      if (CHROME.has(tag)) chrome--;
      if (!hidden) text += " ";
    },
  });
  parser.end(html);
  page.text = text.slice(0, MAX_TEXT_CHARS).replace(/\s+/g, " ").trim();
  return page;
}

const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });

/** Counts words in any script, including languages written without spaces. */
export function countWords(text: string): number {
  let words = 0;
  for (const part of segmenter.segment(text)) if (part.isWordLike) words++;
  return words;
}
