import MiniSearch from "minisearch";
import type { DocType, SearchDoc } from "./docs";

export const PAGES: SearchDoc[] = (
  [
    ["/", "Dashboard", "home today plan"],
    ["/courses", "Courses"],
    ["/review", "Review", "mistakes flashcards due"],
    ["/leaderboard", "Leaderboard", "rank xp"],
    ["/groups", "Groups", "friends invite code"],
    ["/settings", "Settings", "profile nickname test dates dark mode appearance feedback"],
    ["/community-guidelines", "Community guidelines", "rules"],
    ["/about", "About"],
  ] as [string, string, string?][]
).map(([href, title, also]) => ({ id: `page:${href}`, type: "page", title, also, href }));

export type Group = { type: DocType; docs: SearchDoc[] };

/** Lowercase, without accents, so "Asuncion" finds "Asunción". */
const processTerm = (term: string) => term.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Dropped from what a student types, not from the index. */
const ORDINARY = new Set(
  "a an and are as at by did do does for from how in is it of on or that the to was were what when where which who why with".split(
    " ",
  ),
);
const meaningful = (term: string) => {
  const word = processTerm(term);
  return ORDINARY.has(word) ? null : word;
};

export function createSearch() {
  const index = new MiniSearch<SearchDoc>({
    fields: ["title", "also", "context"],
    storeFields: ["id", "type", "title", "context", "href"],
    processTerm,
    searchOptions: {
      boost: { title: 4, also: 2 },
      prefix: true,
      fuzzy: (term) => (term.length > 3 ? 0.2 : false),
      combineWith: "AND",
    },
  });
  index.addAll(PAGES);
  const courses: SearchDoc[] = [];
  return {
    add(docs: SearchDoc[]) {
      const fresh = docs.filter((d) => !index.has(d.id));
      index.addAll(fresh);
      courses.push(...fresh.filter((d) => d.type === "course"));
    },
    /**
     * Every match, grouped by type, with the group holding the best match first. Results with all the words win. If
     * there are none, any word will do. With no text yet: courses and pages.
     */
    search(query: string): Group[] {
      const tries = [
        { processTerm: meaningful },
        { processTerm: meaningful, combineWith: "OR" as const },
        {}, // Nothing but ordinary words so far, like "the".
      ];
      let hits: SearchDoc[] = query.trim() ? [] : [...courses, ...PAGES];
      if (query.trim())
        for (const options of tries) {
          hits = index.search(query, options) as unknown as SearchDoc[];
          if (hits.length) break;
        }
      return [...new Set(hits.map((h) => h.type))].map((type) => ({
        type,
        docs: hits.filter((h) => h.type === type),
      }));
    },
  };
}
export type Search = ReturnType<typeof createSearch>;
