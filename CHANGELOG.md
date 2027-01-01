# Changelog

What changed in each version of Waystone, for the people using it. Every pull request adds a line
under **Unreleased**; a release moves those lines under its version.

## Unreleased

## 0.1.5 — 2027-01-01

- The tasks you planned in your first meeting now count in the first quarter of your plan. In years
  when January 1st falls on a Friday, Saturday or Sunday, as in 2027, Waystone had put them in the
  last quarter of the old year, where they would never have counted. Tasks already planned there are
  moved by themselves the first time this version opens; their due dates stay the same, and there is
  nothing for you to do.
- Waystone's history starts with your first meeting: a task added right after it no longer lands in
  the old year, and no meeting is offered for a quarter before your plan begins.

## 0.1.4 — 2026-12-19

- macOS auto-updater verification release.

## 0.1.3 — 2026-12-19

- Before the Mac: Waystone's identifier is now `com.waystone.app`, and your data moves to the
  folder of that name by itself the first time a new version opens. Add task asks only for the task
  and an optional date, typed in three boxes like every other date; tasks added there sit under
  Tasks in Settings ▸ Goals, where any task can now be changed (its words, priority and area). At a
  meeting those tasks are scored together as Tasks, with no felt score, and left out when there were
  none. Settings has a new Memories section: memories by year, each one changed, kept out of the
  memory of the day, or retired. Levels and priorities read from small to big, left to right.
  Delete or Backspace clears a rating you have selected. Right-clicking no longer opens the
  system's menu, words are no longer selected by accident, and the Settings close button no longer
  lights up when Settings opens.

## 0.1.2 — 2026-12-17

- Clean-up: Settings now lists its sections down the left side; Add memory and Add task are smaller
  and simpler; Signals are added from a small field right in their panel; clicking outside a dialog
  closes it; calmer hovers on the dashboard and calendar; Today says when a new plan begins; Past is
  greyed out for now.
- More clean-up: every rating and felt score, at meetings too, now uses the same bar gauge; Settings
  is simpler, each setting's name on the left and its control on the right; changes made in
  Settings start today, with no date to pick; areas and goals ask why when changed, Signals don't;
  the memory of the day always shows in full; Add memory's field fits a whole memory; no grey box
  is left on the dashboard's + buttons after a dialog closes.
- A third round: in Settings, changing or retiring something opens right under it, with one-word
  buttons (Save, Retire, Drop) and a small × to cancel; the + by each heading lines up with the
  icons below it; new goals are added with the same cards as at a meeting; the birthday is typed in
  three boxes like the first meeting's; the name field is narrower. Every dialog's close × has no
  grey box, and the top scroll arrows on Signals and Tasks sit level with Today's.
- Waystone is now tested on Windows and macOS as well as Linux before each change goes in, and
  every update is checked to be signed with Waystone's own key before it is put up for download.

## 0.1.1 — 2026-12-16

- On Linux, the AppImage now draws everything at the right size when your desktop's text size is
  not 100%, instead of about three quarters of it.

## 0.1.0 — 2026-12-16

- First test release.
- A two-day start that sets up your areas and goals, then a dashboard with a quick daily check-in.
- Quarterly and yearly meetings, each ending with a Markdown report you keep, and a Past view to
  read your stones and memories again.
- Edit words, for changing the app's wording where it stands (development builds only).
- Updates from Settings, only when you ask, with a backup made before every install.
- Builds for Windows, macOS and Linux.
