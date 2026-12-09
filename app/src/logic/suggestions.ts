/**
 * Category suggestions for day two (ADR-0012). Day one's writing is scanned
 * for a few plain keywords per area: the areas it mentions most come first,
 * then the rest of a plain list. Simple on purpose; the keywords are a
 * starting list to tune.
 */

export const AREAS: readonly { readonly name: string; readonly words: readonly string[] }[] = [
  { name: "Health", words: ["health", "sleep", "gym", "running", "run", "workout", "exercise", "doctor", "diet", "walk", "sick", "body", "fit"] },
  { name: "Work", words: ["work", "job", "career", "boss", "office", "project", "promotion", "colleague", "client", "business"] },
  { name: "Family", words: ["family", "mum", "mom", "dad", "parent", "brother", "sister", "kid", "child", "son", "daughter"] },
  { name: "Relationships", words: ["partner", "wife", "husband", "girlfriend", "boyfriend", "marriage", "dating", "love"] },
  { name: "Friends", words: ["friend", "social", "party"] },
  { name: "Money", words: ["money", "saving", "savings", "debt", "budget", "rent", "salary", "invest*", "spend", "bills"] },
  { name: "Learning", words: ["learn", "study", "course", "book", "read", "school", "class", "skill"] },
  { name: "Creativity", words: ["writ*", "music", "guitar", "piano", "paint", "draw", "art", "photo", "craft"] },
  { name: "Home", words: ["home", "house", "flat", "apartment", "garden", "move", "moving", "kitchen"] },
  { name: "Faith", words: ["faith", "pray", "church", "god", "spirit", "meditat*", "worship"] },
  { name: "Adventure", words: ["travel", "trip", "holiday", "vacation", "adventure", "hike", "abroad"] },
];

/**
 * Whether a word is a keyword: the word itself, or with -s, -es, -ed or -ing.
 * A keyword ending in * matches any word it starts ("writ*": writing, wrote not).
 */
function matches(word: string, keyword: string): boolean {
  if (keyword.endsWith("*")) return word.startsWith(keyword.slice(0, -1));
  return [keyword, `${keyword}s`, `${keyword}es`, `${keyword}ed`, `${keyword}ing`].includes(word);
}

/** How often each area's keywords appear in the text. */
export function themeCounts(text: string): Map<string, number> {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const counts = new Map<string, number>();
  for (const area of AREAS) {
    const n = words.filter((w) => area.words.some((k) => matches(w, k))).length;
    if (n > 0) counts.set(area.name, n);
  }
  return counts;
}

/**
 * Suggested category names: the writing's themes, most mentioned first, then
 * the plain list. Names already chosen are left out (any letter case).
 */
export function suggestCategories(writing: readonly string[], chosen: readonly string[]): { fromWriting: string[]; plain: string[] } {
  const taken = new Set(chosen.map((c) => c.trim().toLowerCase()));
  const counts = themeCounts(writing.join("\n"));
  const fromWriting = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || AREAS.findIndex((x) => x.name === a[0]) - AREAS.findIndex((x) => x.name === b[0]))
    .map(([name]) => name)
    .filter((name) => !taken.has(name.toLowerCase()));
  const plain = AREAS.map((a) => a.name).filter((name) => !taken.has(name.toLowerCase()) && !counts.has(name));
  return { fromWriting, plain };
}
