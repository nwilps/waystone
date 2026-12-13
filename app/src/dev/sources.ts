/**
 * DEV-TOOLS (ADR-0029): the interface's own code, as text, so the dev tools
 * can say where each line of words is used (`locations.ts`). Loaded only by
 * the dev tools, which a build for real use leaves out. Temporary.
 */
export const SOURCES: Readonly<Record<string, string>> = import.meta.glob<string>(["../screens/**/*.ts", "../ui/**/*.ts", "../logic/**/*.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});
