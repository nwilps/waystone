# Scores roll up through weighted averages

*Decided 2026-12-08 with Noah.*

*Changed by ADR-0036: how much an area's tasks matter is no longer asked when an area changes;
each keeps the one it has.*

Goal scores average into their category's score; category scores average into the overall score.
Both are weighted averages.

- **Category level** weighs a category in the overall score: Core 3, Important 2 (the default),
  Light 1.
- **Goal priority** weighs a goal against the other goals in its category: High 3, Medium 2 (the
  default), Low 1. Shown as words, never numbers.
- **Elevated.** Any goal can be marked Elevated. It stays in its category for organising and
  reports, and also counts directly in the overall score as if it were its own Core category
  (weight 3): for a goal that matters deeply but sits in a lighter category.
- **The quarter's focus.** At a quarterly meeting the user may pick one category as the quarter's
  focus; until the next quarterly its weight rises above Core (starting at 4, to be tuned). It ships
  with the quarterly meeting, not the first version.
- Levels, priorities, Elevated and focus change like anything else (ADR-0005): dated, with a reason.

**Why.** Importance must be stated, not engineered. Relying on how goals are grouped would push users
to pad categories with goals to make them count. Equal weighting of every goal lets a busy category
drown a neglected one and rewards piling on easy goals. Three plain-word levels are a quick gut call;
exact percentages are false precision. Every weight can be tuned after real use without touching
data.

## In the code

`src/scoring/rollup.ts`; the weights are named in `src/scoring/constants.ts`. The onboarding and
each meeting set the next quarter's focus; Settings and meetings mark goals Elevated and set levels
and a category's tasks-line priority (`app/src/screens/plan-editor.ts`).
