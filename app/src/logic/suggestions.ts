/**
 * Area suggestions for the second half (ADR-0012, ADR-0018, ADR-0026). The
 * reflections are scanned for a few plain keywords per area: the areas they
 * mention most are offered "from what you wrote". Apart from those, every
 * other suggested area is offered too, all up front. Nothing is chosen for
 * the user. Simple on purpose; the keywords are a starting list to tune.
 * The words around them are in `content/interface/onboarding.txt`; the
 * area names stay here, since a chosen one is saved as it is.
 */
import type { Faith } from "../data/types.ts";
import { copyFrom } from "./copy.ts";

const t = copyFrom("interface/onboarding.txt");

export const AREAS: readonly { readonly name: string; readonly words: readonly string[]; readonly faith?: boolean }[] = [
  { name: "Health", words: ["health", "healthy", "sleep", "gym", "run*", "workout", "exercise", "doctor", "diet", "walk", "sick", "body", "fit*", "active", "energy", "eat*", "swim*", "cycl*", "strong"] },
  { name: "Career", words: ["work", "job", "career", "boss", "office", "colleague", "client", "promotion", "business", "manager", "team", "interview", "salary", "shift"] },
  { name: "Finances", words: ["money", "saving*", "save", "debt", "budget", "rent", "invest*", "spend*", "bills", "financ*", "pay", "paid", "afford", "mortgage", "loan", "income"] },
  { name: "Relationships", words: ["partner", "wife", "husband", "girlfriend", "boyfriend", "marriage", "married", "dating", "love", "friend*", "family", "mum", "mom", "dad", "parent*", "brother", "sister", "kid*", "child*", "son", "daughter", "grandm*", "grandp*", "people", "miss*", "together"] },
  { name: "Housekeeping", words: ["home", "house", "flat", "apartment", "garden*", "clean*", "tidy", "kitchen", "chore*", "laundry", "repair*", "cook*", "decorat*", "room"] },
  { name: "Hobbies", words: ["play*", "game*", "hobby", "hobbies", "fun", "sport*", "guitar", "piano", "football", "climb*", "fish*", "hik*", "laugh*", "travel*", "trip"] },
  { name: "Creativity", words: ["writ*", "wrote", "music", "paint*", "draw*", "art", "photo*", "craft*", "making", "build*", "built", "design*", "creat*", "sing*", "song*"] },
  { name: "Learning", words: ["learn*", "study", "studied", "course", "book*", "read", "school", "class*", "skill*", "language", "teach*", "lesson*", "university", "degree"] },
  { name: "Faith", faith: true, words: ["faith", "pray*", "church", "god", "scripture", "bible", "worship", "psalm*", "mass", "jesus", "lord", "sermon"] },
  { name: "Spirituality", faith: true, words: ["spirit*", "meditat*", "stillness", "peace*", "calm", "mindful*", "soul", "journal*", "gratitude", "grateful", "presence", "breath*"] },
  { name: "Side Projects", words: ["project*", "startup", "venture", "launch*", "idea*", "app", "shop", "freelanc*", "podcast", "blog*"] },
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
 * Every suggestion, shown up front (ADR-0026): the areas most lives touch.
 * Faith and Spirituality only when the faith preference includes them
 * (ADR-0021): never for "Leave it out".
 */
export function commonAreas(faith: Faith = "none"): string[] {
  return AREAS.filter((a) => !a.faith || faith !== "none").map((a) => a.name);
}

/**
 * Suggested area names: the writing's themes, most mentioned first, and
 * apart from them the common areas the writing didn't bring up. Names
 * already chosen are left out (any letter case), and so are Faith and
 * Spirituality for "Leave it out".
 */
export function suggestCategories(writing: readonly string[], chosen: readonly string[], faith: Faith = "none"): { fromWriting: string[]; common: string[] } {
  const taken = new Set(chosen.map((c) => c.trim().toLowerCase()));
  const offered = commonAreas(faith);
  const counts = themeCounts(writing.join("\n"));
  const fromWriting = [...counts.entries()]
    .filter(([name]) => offered.includes(name))
    .sort((a, b) => b[1] - a[1] || AREAS.findIndex((x) => x.name === a[0]) - AREAS.findIndex((x) => x.name === b[0]))
    .map(([name]) => name)
    .filter((name) => !taken.has(name.toLowerCase()));
  const common = offered.filter((name) => !taken.has(name.toLowerCase()) && !fromWriting.includes(name));
  return { fromWriting, common };
}

/** How many areas most people end up with. Guidance only: never a rule. */
export const AREA_RANGE = { fewest: 4, most: 6 } as const;

/** "Four to six is a good place to start.", with the count so far once there is one. */
export function areaCountWords(count: number): string {
  const words = t("categories.number-words").split(" ");
  const range = t("categories.range", { fewest: capital(words[AREA_RANGE.fewest]!), most: words[AREA_RANGE.most]! });
  if (count === 0) return range;
  const so = count === 1 ? t("categories.so-far-one") : t("categories.so-far-many", { count: count < words.length ? capital(words[count]!) : count });
  if (count > AREA_RANGE.most) return `${so} ${range} ${t("categories.combine-overlap")}`;
  return `${so} ${range}`;
}

/** The gentle note beside the areas (ADR-0026). Read once; the screen asks as it draws. */
export const SPLIT_OR_COMBINE = t("categories.split-or-combine");

const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1);
