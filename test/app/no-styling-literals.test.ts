import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Every styling value lives in tokens.css (as in Write-ist). A colour or a size
// written straight into a component's stylesheet is a theme that can't be swapped.
// The dev tools' sheet (ADR-0022, temporary) is held to the same rule.
const styleDirs = ["app/src/style", "app/src/dev"].filter((dir) => existsSync(dir));
const sheets = styleDirs.flatMap((dir) => readdirSync(dir).filter((name) => name.endsWith(".css") && name !== "tokens.css").map((name) => join(dir, name)));

describe("stylesheets outside tokens.css", () => {
  it.each(sheets)("%s holds no colour or size literal", (name) => {
    const css = readFileSync(name, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\b\d+(\.\d+)?(px|rem|em|pt)\b/);
    expect(css).not.toMatch(/\brgba?\(|\bhsla?\(/);
  });
});

// Nor does a component's code: a colour set from a script is a theme that can't be swapped either.
const scripts = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? scripts(join(dir, e.name)) : e.name.endsWith(".ts") ? [join(dir, e.name)] : []));

describe("the interface's code", () => {
  it.each(scripts("app/src"))("%s holds no colour literal", (name) => {
    const code = readFileSync(name, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(code).not.toMatch(/["'`]#[0-9a-fA-F]{3,8}\b/);
    expect(code).not.toMatch(/\brgba?\(|\bhsla?\(/);
  });
});
