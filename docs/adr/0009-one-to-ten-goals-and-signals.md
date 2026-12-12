# 1–10 goals and Signals

*Decided 2026-12-08 with Noah.*

*Changed by ADR-0028: a 1–10 goal set at the onboarding keeps its starting rating, its target two
above it (8 if skipped), and each quarterly meeting asks whether the target still fits. The score
is still against the target alone.*

The 1–10 style splits in two, by whether the thing is worked on directly.

**1–10 goals** (worked on directly: gratitude, "how well did I handle that"). The user rates daily or
weekly and sets a target rating (say 7). At or above the target = 100; below scales down (an average
of 6 against 7 ≈ 86); above shows as overflow. No volume win-back. Counts in the weighted tree like
any goal.

**Signals** (things that just are, or improve only indirectly: happiness, motivation, energy,
stress). Rated in the daily check-in with no target and no score. Signals sit outside the categories
and never touch any score. The user decides whether something is a goal or a Signal and can switch
later (ADR-0005).

**What Signals are for.** Spotting relationships both ways: how Signals affect goals ("you wrote
about 40% more on days motivation was 7+") and how goals move Signals (more workouts, more energy).
Reports phrase these as things to notice, not proof, only once there are enough days, and compare
within a quarter or year rather than across many years, since a person's sense of a "7" drifts.

**Timing.** Recording Signals is in the first version; pattern-spotting arrives with the quarterly
meeting, once there is data.

**Why.** Scoring yourself against moods you can't control turns hard seasons into failures you never
chose. Indirect things are best watched as outcomes: work on the goals that feed them and watch the
Signal move.
