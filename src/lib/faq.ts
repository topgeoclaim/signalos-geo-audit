import { BOT_TIERS } from "./robots.ts";

const [live, search, training] = BOT_TIERS.map(({ bots }) => bots.join(", "));

/** Shown on the page and repeated in its JSON-LD, so the two always match. */
export const FAQ = [
  {
    question: "What is a GEO audit?",
    answer: "GEO stands for generative engine optimization: making a site easy for AI search engines to find, read and quote. This audit looks at one public web page and scores the parts you control. It covers crawler access, discovery files, structured data, how the content is written, and basics such as the title and canonical link.",
  },
  {
    question: "Will a high score get my site cited by AI?",
    answer: "Not by itself. The score describes technical readiness: whether AI search engines can reach your page, read it and tell who it belongs to. Each engine decides what to quote, and no tool can guarantee citations, rankings or listings. Use the score to find and fix what stands in the way.",
  },
  {
    question: "Which AI crawlers does it check?",
    answer: `It reads your robots.txt rules for these names. Live AI search: ${live}. Standard search: ${search}. AI training: ${training}. A firewall can also turn crawlers away, and that does not show up in robots.txt, so check your firewall settings as well.`,
  },
  {
    question: "What does it cost?",
    answer: "The audit is free and needs no account. The code is open source under the MIT License, so you can also run your own copy. The one optional extra is an AI-written summary, which uses your own Anthropic API key. Anthropic bills that to your account, and the key goes straight from your browser to them.",
  },
  {
    question: "What happens to the address I enter?",
    answer: "The server fetches that page, its robots.txt, sitemap and llms files, then sends the results back to your browser. There is no database, so the app keeps no copy of your report. It stays in the open tab until you close it or run another audit. Print it or save it as a PDF to keep it.",
  },
];
