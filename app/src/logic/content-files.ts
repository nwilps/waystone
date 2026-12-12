/**
 * Every text file in `content/` that ships with the app (ADR-0004), read
 * once, by its path under `content/` ("onboarding/script.txt"). Screens ask
 * for a file's text when they draw, not when they load, so the words on the
 * paper are always the file's.
 *
 * The brand art is not read here: `ui/title.ts` keeps it byte for byte.
 */

const read = (files: Record<string, string>): Map<string, string> =>
  new Map(
    Object.entries(files)
      .filter(([path]) => !path.includes("/content/brand/"))
      .map(([path, text]) => [path.slice(path.indexOf("/content/") + "/content/".length), text]),
  );

/** The files as this copy of the module loaded them. Exported for the dev server's hot update only. */
export const LOADED: Map<string, string> = read(import.meta.glob<string>("../../../content/**/*.txt", { query: "?raw", import: "default", eager: true }));
/** The files as the paper reads them: one map, kept across the dev server's hot updates. */
const FILES: Map<string, string> = import.meta.hot?.data.files ?? LOADED;

/*
 * DEV-TOOLS (ADR-0029): when a content file changes on disk, the dev server
 * hands over its new words here instead of loading the paper again, so a
 * meeting stays where it was while its words are edited. Never in a build.
 */
if (import.meta.hot) {
  import.meta.hot.data.files = FILES;
  import.meta.hot.accept((next) => {
    const fresh = (next as { LOADED?: Map<string, string> } | undefined)?.LOADED;
    if (!fresh) return;
    for (const [path, text] of fresh) FILES.set(path, text);
    for (const [path, text] of unsavedContent) if (fresh.get(path) === text) unsavedContent.delete(path);
  });
}

/** Every content file's path, in alphabetical order. */
export const CONTENT_PATHS: readonly string[] = [...FILES.keys()].sort();

/**
 * DEV-TOOLS (ADR-0027): words typed in the wording editor and not yet saved,
 * by path, so its preview shows them on the real screens. Always empty
 * outside dev mode.
 */
export const unsavedContent: Map<string, string> = import.meta.hot?.data.unsaved ?? new Map<string, string>();
if (import.meta.hot) import.meta.hot.data.unsaved = unsavedContent;

/**
 * DEV-TOOLS (ADR-0029): set by Edit words, in a dev build only, while it is
 * on: puts the invisible marks around each line of words (`dev/marks.ts`).
 * Always null in a build for real use.
 */
export const devContent: { decorate: ((path: string, text: string) => string) | null } = { decorate: null };

/** A content file's text. */
export function contentText(path: string): string {
  const text = plainContentText(path);
  return import.meta.env.DEV && devContent.decorate ? devContent.decorate(path, text) /* DEV-TOOLS */ : text;
}

/** A content file's text exactly as written, never marked: for the dev tools, which read lines. */
export function plainContentText(path: string): string {
  const text = unsavedContent.get(path) /* DEV-TOOLS */ ?? FILES.get(path);
  if (text === undefined) throw new Error(`There is no content file ${path}.`);
  return text;
}
