import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * The visual pass's design tokens (docs/design/visual-pass.md): exactly two
 * faces, reading and interface, named only in tokens.css, so swapping a face
 * is a one-line change; the faces bundled with their licences, for offline
 * use; and every colour given for both light and dark.
 */
const TOKENS = "app/src/style/tokens.css";
const tokens = readFileSync(TOKENS, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
// Paths with forward slashes on every system, so tokens.css itself is left out on Windows too.
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(`${dir}/${f}`).isDirectory() ? files(`${dir}/${f}`) : [`${dir}/${f}`]));
const sources = [...files("app/src").filter((f) => /\.(ts|css)$/.test(f) && f !== TOKENS), "app/index.html"];
const families = [...new Set([...tokens.matchAll(/@font-face\s*{[^}]*font-family:\s*"([^"]+)"/g)].map((m) => m[1]!))];

/** A block's custom properties, by name. */
function properties(selector: string): Map<string, string> {
  const start = tokens.indexOf(`${selector} {`);
  const body = tokens.slice(start, tokens.indexOf("}", start));
  return new Map([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
}

describe("the faces", () => {
  it("are exactly two tokens, reading and interface, each on one line", () => {
    const faces = [...tokens.matchAll(/(--face-[\w-]+):/g)].map((m) => m[1]);
    expect(faces).toEqual(["--face-reading", "--face-interface"]);
    expect(properties(":root").get("--face-reading")).toMatch(/^"Literata"/);
    expect(properties(":root").get("--face-interface")).toMatch(/^"Source Sans 3"/);
  });

  it("are bundled, with the licence beside them", () => {
    expect(families.sort()).toEqual(["Literata", "Source Sans 3"]);
    const urls = [...tokens.matchAll(/url\("([^"]+)"\)/g)].map((m) => join(dirname(TOKENS), m[1]!));
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) expect(existsSync(url), url).toBe(true);
    expect(tokens).not.toMatch(/https?:/);
    for (const licence of ["Literata-OFL.txt", "SourceSans3-OFL.txt"]) expect(readFileSync(join(dirname(TOKENS), "fonts", licence), "utf8")).toContain("SIL Open Font License, Version 1.1");
  });

  it.each(sources)("%s names no face and uses only the two tokens", (path) => {
    const text = readFileSync(path, "utf8");
    for (const family of families) expect(text, family).not.toContain(family);
    for (const [, value] of text.matchAll(/font-family:\s*([^;]+);/g)) {
      // The ASCII title alone needs every glyph one width: the system's generic monospace.
      expect(["var(--face-reading)", "var(--face-interface)", "inherit", "monospace"], value).toContain(value!.trim());
    }
  });
});

describe("the colours", () => {
  it("are all given for dark as well as light", () => {
    const light = [...properties(":root")].filter(([name, value]) => /^--(colour|shadow)/.test(name) && !value.startsWith("var("));
    const dark = properties(':root[data-theme="dark"]');
    expect(light.length).toBeGreaterThan(10);
    for (const [name] of light) expect(dark.has(name), name).toBe(true);
  });

  it("have one accent", () => {
    const accents = [...properties(":root").keys()].filter((name) => name.startsWith("--colour-accent"));
    expect(accents.sort()).toEqual(["--colour-accent", "--colour-accent-hover", "--colour-accent-soft"]);
  });
});
