import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CONTENT_PATHS } from "../../../app/src/logic/content-files.ts";
import { copyWords } from "../../../app/src/logic/copy.ts";
import { parseSections } from "../../../app/src/logic/content.ts";

/*
 * The interface's words in `content/interface/` (ADR-0027): every key the
 * code asks for is in its file, every key in a file is asked for, and each
 * key holds one line. Keys are written as literals, `t("load.lighten")`, so
 * this can read them.
 */
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : f.endsWith(".ts") ? [join(dir, f)] : []));
const SOURCES = files("app/src").map((path) => ({ path, text: readFileSync(path, "utf8") }));
const COPY_FILES = CONTENT_PATHS.filter((p) => p.startsWith("interface/"));

/** Each source's copy file and the keys it asks for. */
function used(): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const { text } of SOURCES) {
    for (const [, name, path] of text.matchAll(/const (\w+) = copyFrom\("([^"]+)"\)/g)) {
      const keys = out.get(path!) ?? new Set<string>();
      for (const [, key] of text.matchAll(new RegExp(`\\b${name}\\("([^"]+)"`, "g"))) keys.add(key!);
      out.set(path!, keys);
    }
  }
  return out;
}

describe("the interface's words", () => {
  it("has every key the code asks for, and nothing the code doesn't", () => {
    const asked = used();
    for (const [path, keys] of asked) {
      expect(COPY_FILES, path).toContain(path);
      const words = copyWords(path);
      for (const key of keys) expect(words.has(key), `${path} [${key}]`).toBe(true);
    }
    for (const path of COPY_FILES) {
      const keys = asked.get(path) ?? new Set();
      for (const key of copyWords(path).keys()) expect(keys.has(key), `${path} [${key}] is never used`).toBe(true);
    }
  });

  it("holds one line under each key, and no key twice", () => {
    for (const path of COPY_FILES) {
      const sections = parseSections(readFileSync(join("content", path), "utf8"));
      for (const s of sections) expect(s.lines, `${path} [${s.name}]`).toHaveLength(1);
      const names = sections.map((s) => s.name);
      expect(new Set(names).size, path).toBe(names.length);
    }
  });

  it("never asks with a key built at run time", () => {
    for (const { path, text } of SOURCES) {
      for (const [, name] of text.matchAll(/const (\w+) = copyFrom\(/g)) expect(text, path).not.toMatch(new RegExp(`\\b${name}\\(\``));
    }
  });
});
