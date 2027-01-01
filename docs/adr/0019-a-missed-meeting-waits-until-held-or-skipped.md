# A missed meeting waits until it is held or skipped

*Decided 2026-12-09 with Noah. Adds to ADR-0016's meeting windows.*

*Added to by ADR-0039: a meeting for a quarter before the first meeting's plan is never offered.*

**A meeting never silently disappears.** Each meeting can be held in a window around its date
(a few days before, up to a month after, closing when the next opens). If the window passes and the
meeting was never started, the dashboard keeps offering it: "Your Q4 2027 meeting is waiting. Its
days have passed, but it can still be held." It stays there until it is held, or the user skips it.

**Skipping takes a reason.** "Skip it" opens one line asking why; the reason is kept with the
history, like any other change (ADR-0005). A skipped meeting stays skipped: it can't be started
afterwards, and the record can't be edited or removed.

**Oldest first, ahead of the one due now.** If more than one meeting was missed, they are offered
one at a time, oldest first, and a missed meeting comes before the one whose window is open today.
Q4's window, for example, closes the day before the yearly meeting's opens: a missed Q4 meeting is
offered first, and the yearly meeting is ready as soon as Q4 is held or skipped.

**Held late, a meeting is still the same meeting.** It reviews its own period, scored up to the
period's end, and plans the quarter after it, as if it had been held on time.

**Why.** A meeting is a stone on the cairn and a report the user keeps (ADR-0002). A gap should be a
choice the user made and can see the reason for later, not something the calendar did quietly.

**Rejected.** Letting a missed meeting lapse (the earlier behaviour): a busy fortnight could lose a
quarter's review with no word said. Offering only the newest missed meeting: simpler, but it skips
the older ones without a reason.

## In the code

- `app/src/logic/meetings.ts`: `meetingStatus` takes the skips and returns `missed` for the oldest
  meeting whose window has closed, unheld and unskipped, since the onboarding.
- `src-tauri/migrations/0004_meeting_skips.sql`: one append-only row per skipped meeting (kind,
  period, reason), with a random ID and a device ID. `store::skip_meeting` refuses a meeting
  already started; `store::begin_meeting` refuses one skipped.
- The dashboard shows "Hold it now" and a quiet "Skip it" that asks why.
