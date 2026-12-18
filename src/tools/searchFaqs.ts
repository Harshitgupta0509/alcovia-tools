import { Faq } from "../data.js";
import { Tool } from "../types.js";

const MIN_COVERAGE = 0.55;
const MIN_QUERY_WEIGHT = 1.5;
const UNKNOWN_WORD_VALUE = 0.75;
const ANSWER_MATCH_VALUE = 0.8;

const STOP = new Set(
  ("a an the is are was were be been do does did i my me we our us you your it its he she his her they their to of for in on at and or if " +
    "can could would should will how what when where who why which there this that with about any get got have has had during " +
    "please tell know want need needed like hi hello thanks thank much many also just next all some offer give provide see explain " +
    "by as from after before not end happen period minimum maximum old current latest full policy rule limit meaning mean detail info information work time timing " +
    "tuesday wednesday thursday friday sunday today tomorrow").split(" "),
);

const SYNONYMS: [RegExp, string][] = [
  [/\bmoney back\b|\breimburs\w*/g, "refund"],
  [/\bfees? refund\b|\brefund (of )?(the |my |our )?fees?\b/g, "refund"],
  [/\bchange (a |the |my |our )?sessions?\b/g, "reschedule"],
  [/\bchange (the |my |our )?(time|timing|date|day|slot)\b|\b(move|postpone|rebook|shift)\b/g, "reschedule"],
  [/\bto (another|a different|a new) (day|time|date|slot)\b/g, "reschedule"],
  [/\b(join|joined|joining)\b/g, "start"],
  [/\bchristmas\b/g, "winter"],
  [/\bnew year'?s?\b/g, "january"],
  [/\b(holidays?|vacations?)\b/g, "break"],
  [/\b(child|children|kids?|son|daughter)\b/g, "student"],
  [/\b(length|duration)\b/g, "long"],
  [/\b(switch|swap|replace|different)\b/g, "change"],
  [/\b(reach|talk to|speak to)\b/g, "contact"],
  [/\binstall\b/g, "download"],
  [/\bprivacy\b/g, "data protected"],
  [/\b(safe|secure|private|protection)\b/g, "protected"],
  [/\b(absent|skip|skipped)\b/g, "miss"],
  [/\b(pay|paying|paid)\b/g, "payment"],
  [/\binstallments?\b/g, "instalment"],
  [/\bprogram\b/g, "programme"],
];

function stem(word: string): string {
  let w = word;
  if (w.length <= 3) return w;
  if (w.endsWith("ies")) w = w.slice(0, -3) + "y";
  else if (/(ss|x|z|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  const ending = /(ing|ed|ly)$/.exec(w)?.[0];
  if (ending && w.length - ending.length >= 4) w = w.slice(0, -ending.length);
  return w.endsWith("e") && w.length > 4 ? w.slice(0, -1) : w;
}

function tokens(text: string): Set<string> {
  const words = text.toLowerCase().replace(/'s\b/g, "").split(/[^a-z0-9]+/);
  return new Set(words.filter((w) => w && !/^\d+$/.test(w) && !STOP.has(w) && !STOP.has(w.replace(/s$/, ""))).map(stem));
}

const reword = (query: string) => SYNONYMS.reduce((q, [from, to]) => q.replace(from, to), query.toLowerCase());

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function newestPerQuestion(faqs: Faq[]): Faq[] {
  const best = new Map<string, Faq>();
  for (const f of faqs) {
    const k = norm(f.question);
    const cur = best.get(k);
    if (!cur || f.updated_at > cur.updated_at) best.set(k, f);
  }
  return [...best.values()];
}

export const searchFaqs: Tool = {
  name: "search_faqs",
  description:
    "Searches the programme FAQs (rescheduling rules, refunds, session length, breaks, payments and so on) and returns the " +
    "best matches, most relevant first, each with its last-updated date. Use it for policy questions. Where the FAQs hold an " +
    "old and a new version of the same answer, only the newest is returned. Some entries are internal and are returned only " +
    "to coaches. An empty 'results' list means the FAQs do not cover the question (for example price or contact details) " +
    "or the query was too general: say so or ask for detail; do not answer from memory.",
  inputSchema: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1, maxLength: 200, description: "The question or keywords, e.g. 'how long is a mentor session'." },
    },
    required: ["query"],
    additionalProperties: false,
  },
  run: ({ db, caller, args }) => {
    const visible = newestPerQuestion(db.faqs).filter((f) => caller.role === "coach" || f.audience === "all");
    const query = [...tokens(reword(args.query))];

    const docs = visible.map((f) => ({ f, q: tokens(f.question), a: tokens(f.answer) }));
    const weight = (t: string) => {
      const inFaqs = docs.filter((d) => d.q.has(t) || d.a.has(t)).length;
      return Math.log((docs.length + 1) / (inFaqs + 0.5)) * (inFaqs === 0 ? UNKNOWN_WORD_VALUE : 1);
    };
    const total = query.reduce((sum, t) => sum + weight(t), 0);
    if (total < MIN_QUERY_WEIGHT) return { results: [] };

    const scored = docs
      .map((d) => {
        const got = query.reduce((sum, t) => sum + (d.q.has(t) ? 1 : d.a.has(t) ? ANSWER_MATCH_VALUE : 0) * weight(t), 0);
        return { f: d.f, coverage: got / total };
      })
      .filter((x) => x.coverage >= MIN_COVERAGE)
      .sort((a, b) => b.coverage - a.coverage || b.f.updated_at.localeCompare(a.f.updated_at));

    const top = scored[0]?.coverage ?? 0;
    const results = scored
      .filter((x) => x.coverage >= top * 0.9)
      .slice(0, 3)
      .map(({ f }) => ({ faq_id: f.faq_id, question: f.question, answer: f.answer, updated_at: f.updated_at }));
    return { results };
  },
};
