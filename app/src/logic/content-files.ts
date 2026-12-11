/**
 * Every text file in `content/` that ships with the app (ADR-0004), read
 * once, by its path under `content/` ("onboarding/script.txt"). Screens ask
 * for a file's text when they draw, not when they load, so the words on the
 * paper are always the file's.
 *
 * The brand art is not read here: `ui/title.ts` keeps it byte for byte.
 */

const FILES: ReadonlyMap<string, string> = new Map(
  Object.entries(import.meta.glob<string>("../../../content/**/*.txt", { query: "?raw", import: "default", eager: true }))
    .filter(([path]) => !path.includes("/content/brand/"))
    .map(([path, text]) => [path.slice(path.indexOf("/content/") + "/content/".length), text]),
);

/** Every content file's path, in alphabetical order. */
export const CONTENT_PATHS: readonly string[] = [...FILES.keys()].sort();

/**
 * DEV-TOOLS (ADR-0027): words typed in the wording editor and not yet saved,
 * by path, so its preview shows them on the real screens. Always empty
 * outside dev mode.
 */
export const unsavedContent = new Map<string, string>();

/** A content file's text. */
export function contentText(path: string): string {
  const text = unsavedContent.get(path) /* DEV-TOOLS */ ?? FILES.get(path);
  if (text === undefined) throw new Error(`There is no content file ${path}.`);
  return text;
}
