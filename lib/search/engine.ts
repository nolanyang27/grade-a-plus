import MiniSearch from "minisearch";
import type { DocType, SearchDoc } from "./docs";

export const PAGES: SearchDoc[] = (
  [
    ["/", "Home", "today plan"],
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
const PER_GROUP = 5;

/** Lowercase, without accents, so "Asuncion" finds "Asunción". */
const processTerm = (term: string) => term.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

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
    /** Grouped by type, with the group holding the best match first. No text yet: courses and pages. */
    search(query: string): Group[] {
      const asked = query.trim() !== "";
      const hits = asked ? (index.search(query) as unknown as SearchDoc[]) : [...courses, ...PAGES];
      return [...new Set(hits.map((h) => h.type))].map((type) => ({
        type,
        docs: hits.filter((h) => h.type === type).slice(0, asked ? PER_GROUP : undefined),
      }));
    },
  };
}
export type Search = ReturnType<typeof createSearch>;
