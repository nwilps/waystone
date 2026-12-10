/**
 * Category suggestions for day two (ADR-0012, ADR-0018). Day one's writing is
 * scanned for a few plain keywords per area: the areas it mentions most are
 * offered "from what you wrote". Apart from those, a short list of common
 * areas is offered as optional ideas. Nothing is chosen for the user. Simple
 * on purpose; the keywords are a starting list to tune.
 */

export const AREAS: readonly { readonly name: string; readonly words: readonly string[] }[] = [
  { name: "Health", words: ["health", "sleep", "gym", "running", "run", "workout", "exercise", "doctor", "diet", "walk", "sick", "body", "fit"] },
  { name: "Work", words: ["work", "job", "career", "boss", "office", "project", "promotion", "colleague", "client", "business"] },
  { name: "Family", words: ["family", "mum", "mom", "dad", "parent", "brother", "sister", "kid", "child", "son", "daughter"] },
  { name: "Relationships", words: ["partner", "wife", "husband", "girlfriend", "boyfriend", "marriage", "dating", "love"] },
  { name: "Friends", words: ["friend", "social", "party"] },
  { name: "Money", words: ["money", "saving", "savings", "debt", "budget", "rent", "salary", "invest*", "spend", "bills"] },
  { name: "Learning", words: ["learn", "study", "course", "book", "read", "school", "class", "skill"] },
  { name: "Creativity", words: ["writ*", "music", "guitar", "piano", "paint", "draw", "art", "photo", "craft", "play", "game", "hobby", "fun"] },
  { name: "Home", words: ["home", "house", "flat", "apartment", "garden", "move", "moving", "kitchen"] },
  { name: "Inner life", words: ["faith", "pray", "church", "god", "spirit*", "meditat*", "worship", "journal*", "therapy", "anxious", "anxiety", "calm", "peace", "worry", "worried", "mood", "grateful"] },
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

/** The areas most lives touch, offered as optional ideas beside the writing's own. */
export const COMMON_AREAS: readonly string[] = ["Health", "Work", "Money", "Relationships", "Creativity", "Home", "Learning", "Inner life"];

/**
 * Suggested category names: the writing's themes, most mentioned first, and
 * apart from them the common areas the writing didn't bring up. Names
 * already chosen are left out (any letter case).
 */
export function suggestCategories(writing: readonly string[], chosen: readonly string[]): { fromWriting: string[]; common: string[] } {
  const taken = new Set(chosen.map((c) => c.trim().toLowerCase()));
  const counts = themeCounts(writing.join("\n"));
  const fromWriting = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || AREAS.findIndex((x) => x.name === a[0]) - AREAS.findIndex((x) => x.name === b[0]))
    .map(([name]) => name)
    .filter((name) => !taken.has(name.toLowerCase()));
  const common = COMMON_AREAS.filter((name) => !taken.has(name.toLowerCase()) && !counts.has(name));
  return { fromWriting, common };
}

/** How many areas most people end up with. Guidance only: never a rule. */
export const AREA_RANGE = { fewest: 4, most: 7 } as const;

/** "Most people land on four to seven.", with the count so far once there is one. */
export function areaCountWords(count: number): string {
  const words = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  const range = `Most people land on ${words[AREA_RANGE.fewest]} to ${words[AREA_RANGE.most]}.`;
  if (count === 0) return range;
  const so = `${count === 1 ? "One area" : `${count < words.length ? capital(words[count]!) : count} areas`} so far.`;
  if (count > AREA_RANGE.most) return `${so} ${range} Merging two that overlap can help.`;
  return `${so} ${range}`;
}

const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1);
