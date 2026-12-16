/**
 * The closing slide's statement (Noah, 2026-12-15): the words of the way on,
 * set large beside its arrow on two staggered lines. Whatever the copy says,
 * its words break where the longer line is shortest, so the two stay balanced;
 * one word stays one line. Pure: the stepper draws it.
 */
export function statementLines(words: string): string[] {
  const parts = words.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts;
  let best = 1;
  let shortest = Infinity;
  for (let at = 1; at < parts.length; at++) {
    const longer = Math.max(parts.slice(0, at).join(" ").length, parts.slice(at).join(" ").length);
    if (longer < shortest) (shortest = longer), (best = at);
  }
  return [parts.slice(0, best).join(" "), parts.slice(best).join(" ")];
}
