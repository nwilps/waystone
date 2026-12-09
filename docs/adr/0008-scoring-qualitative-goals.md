# Scoring qualitative goals

*Decided 2026-12-08 with Noah. Its second worked example was corrected by ADR-0016.*

Qualitative goals combine showing up with how well it went. There are two kinds, chosen when the goal
is set, weighted by how trustworthy the quality measure is.

**Concrete (a hard number: words written, pages read).** The user sets the target in whatever unit
they think in (per session, week, month or year) and how many sessions a week they aim for; the app
derives per-session and per-week targets (100,000 words a year at 4 sessions a week ≈ 1,920 a week,
480 a session). Each week is:

- **Consistency, 25%:** did each session hit its per-session target? Partial credit (300 of 500 =
  0.6 of a session), and no session counts for more than one.
- **Pooled weekly total, 75%:** the week's total against the weekly target, so big days cover small
  ones within the week. Capped at 100 for scoring, with the real number shown as overflow. Nothing
  carries past the week.

Against 4 × 500 a week, two 1,000-word sessions give 25% × 50 + 75% × 100 = 87.5, and four 200-word
sessions give 25% × 40 + 75% × 40 = 40 (each session earns 0.4 of its credit, and the week pools
800 of 2,000). Extra words always count toward the weekly total.

**Vague (a 1–10 rating: focus during prayer, reading comprehension).** Showing up carries most of
the weight: **sessions done, 75%** (scored like frequency) and **average rating, 25%**, across the
sessions done (one tap after checking off).

**Volume.** For both kinds, the quarter's total against the quarter's target wins back half the gap
(ADR-0007).

**Why.** A count is a hard fact; a self-rating drifts over time, so it gets less weight. The 75/25
splits are starting values. A goal can switch kinds like any style switch (ADR-0005).

**Rejected.** A flat 50/50 per session (treats a word count and a feeling as equally reliable, and
wastes the extra words of a big session).

