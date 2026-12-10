-- Waystone's first schema (ADR-0001, ADR-0003).
--
-- Rules that hold for every table below:
--
-- - **Built for several devices from day one (ADR-0003).** Every row that will
--   one day travel between devices has a random text ID (never an auto-number,
--   which two devices would both hand out), the device that wrote it, and when.
--   Sync will be devices exchanging the rows the other lacks.
-- - **Nothing is ever deleted (ADR-0005).** History tables are append-only:
--   a change is a new row, and triggers refuse UPDATE and DELETE.
-- - Days are local calendar days, 'YYYY-MM-DD'. Moments (`*_at`) are UTC,
--   ISO 8601 ('2027-01-04T07:30:00.000Z'), so they sort as text.
-- - Tracking styles are not listed in a CHECK: new styles arrive in updates
--   (ADR-0005), and SQLite can't change a CHECK without rebuilding the table.
--   The app checks the style name and its JSON settings.

-- This device. Local only: never synced, and created fresh with each database.
CREATE TABLE this_device (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  id TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

INSERT INTO this_device (singleton, id, created_at)
VALUES (1, lower(hex(randomblob(16))), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

-- Local settings (window, report folder, and so on). Local only, editable.
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

-- Meetings: yearly and quarterly (ADR-0002). A meeting is written once when it
-- starts and once more when it finishes; after that it never changes.
CREATE TABLE meetings (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  kind TEXT NOT NULL CHECK (kind IN ('yearly', 'quarterly')),
  -- The period the meeting reviews.
  period_start TEXT NOT NULL CHECK (period_start GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  period_end TEXT NOT NULL CHECK (period_end GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  device_id TEXT NOT NULL,
  CHECK (period_start <= period_end)
) STRICT;

CREATE TRIGGER meetings_change_once BEFORE UPDATE ON meetings
WHEN OLD.finished_at IS NOT NULL
  OR NEW.id IS NOT OLD.id
  OR NEW.kind IS NOT OLD.kind
  OR NEW.period_start IS NOT OLD.period_start
  OR NEW.period_end IS NOT OLD.period_end
  OR NEW.started_at IS NOT OLD.started_at
  OR NEW.device_id IS NOT OLD.device_id
BEGIN
  SELECT RAISE(ABORT, 'A meeting only changes once, when it finishes.');
END;

CREATE TRIGGER meetings_never_deleted BEFORE DELETE ON meetings
BEGIN
  SELECT RAISE(ABORT, 'Meetings are never deleted.');
END;

-- Categories (ADR-0005, ADR-0006). The identity row never changes; everything
-- that can change lives in dated versions.
CREATE TABLE categories (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  created_at TEXT NOT NULL,
  device_id TEXT NOT NULL
) STRICT;

-- The version in effect on a day is the one with the latest `effective_on` on
-- or before it; two on the same day are ordered by `recorded_at`, then `id`.
-- Retiring is a version too: from its `effective_on`, the category is retired,
-- and the reason is required. During a meeting every change needs a reason.
CREATE TABLE category_versions (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  category_id TEXT NOT NULL REFERENCES categories (id),
  effective_on TEXT NOT NULL CHECK (effective_on GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  level TEXT NOT NULL DEFAULT 'Important' CHECK (level IN ('Core', 'Important', 'Light')),
  -- The weight of the category's pooled tasks line among its goals (ADR-0011).
  tasks_priority TEXT NOT NULL DEFAULT 'Medium' CHECK (tasks_priority IN ('High', 'Medium', 'Low')),
  retired INTEGER NOT NULL DEFAULT 0 CHECK (retired IN (0, 1)),
  reason TEXT,
  meeting_id TEXT REFERENCES meetings (id),
  recorded_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  CHECK (retired = 0 OR reason IS NOT NULL),
  CHECK (meeting_id IS NULL OR reason IS NOT NULL)
) STRICT;

CREATE INDEX category_versions_by_category ON category_versions (category_id, effective_on, recorded_at);

-- Goals. A goal can move between categories, so its category is versioned.
CREATE TABLE goals (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  created_at TEXT NOT NULL,
  device_id TEXT NOT NULL
) STRICT;

CREATE TABLE goal_versions (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  goal_id TEXT NOT NULL REFERENCES goals (id),
  effective_on TEXT NOT NULL CHECK (effective_on GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  category_id TEXT NOT NULL REFERENCES categories (id),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  priority TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('High', 'Medium', 'Low')),
  elevated INTEGER NOT NULL DEFAULT 0 CHECK (elevated IN (0, 1)),
  -- The tracking style ('frequency', 'negative-frequency', 'qualitative',
  -- 'rating') and its settings as JSON, read by that style's code (ADR-0005).
  style TEXT NOT NULL CHECK (length(style) > 0),
  style_config TEXT NOT NULL CHECK (json_valid(style_config)),
  retired INTEGER NOT NULL DEFAULT 0 CHECK (retired IN (0, 1)),
  reason TEXT,
  meeting_id TEXT REFERENCES meetings (id),
  recorded_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  CHECK (retired = 0 OR reason IS NOT NULL),
  CHECK (meeting_id IS NULL OR reason IS NOT NULL)
) STRICT;

CREATE INDEX goal_versions_by_goal ON goal_versions (goal_id, effective_on, recorded_at);

-- Check-ins (ADR-0003): entries, never edited. A correction or a backfill is a
-- new row; for each goal and day the newest row wins. A `value` of JSON null
-- clears the day back to unknown.
CREATE TABLE check_ins (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  goal_id TEXT NOT NULL REFERENCES goals (id),
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  -- What the user logged, shaped by the goal's style on that day.
  value TEXT NOT NULL CHECK (json_valid(value)),
  logged_at TEXT NOT NULL,
  device_id TEXT NOT NULL
) STRICT;

CREATE INDEX check_ins_by_goal_day ON check_ins (goal_id, day, logged_at);

CREATE VIEW check_ins_current AS
SELECT c.*
FROM check_ins c
WHERE NOT EXISTS (
  SELECT 1 FROM check_ins n
  WHERE n.goal_id = c.goal_id
    AND n.day = c.day
    AND (n.logged_at > c.logged_at OR (n.logged_at = c.logged_at AND n.id > c.id))
);

-- Signals (ADR-0009): rated daily, never scored, outside the categories.
CREATE TABLE signals (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  created_at TEXT NOT NULL,
  device_id TEXT NOT NULL
) STRICT;

CREATE TABLE signal_versions (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  signal_id TEXT NOT NULL REFERENCES signals (id),
  effective_on TEXT NOT NULL CHECK (effective_on GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  retired INTEGER NOT NULL DEFAULT 0 CHECK (retired IN (0, 1)),
  reason TEXT,
  meeting_id TEXT REFERENCES meetings (id),
  recorded_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  CHECK (retired = 0 OR reason IS NOT NULL),
  CHECK (meeting_id IS NULL OR reason IS NOT NULL)
) STRICT;

-- Signal ratings follow the check-in rules: never edited, newest per day wins,
-- and a NULL rating clears the day.
CREATE TABLE signal_ratings (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  signal_id TEXT NOT NULL REFERENCES signals (id),
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  rating INTEGER CHECK (rating BETWEEN 1 AND 10),
  logged_at TEXT NOT NULL,
  device_id TEXT NOT NULL
) STRICT;

CREATE INDEX signal_ratings_by_signal_day ON signal_ratings (signal_id, day, logged_at);

CREATE VIEW signal_ratings_current AS
SELECT r.*
FROM signal_ratings r
WHERE NOT EXISTS (
  SELECT 1 FROM signal_ratings n
  WHERE n.signal_id = r.signal_id
    AND n.day = r.day
    AND (n.logged_at > r.logged_at OR (n.logged_at = r.logged_at AND n.id > r.id))
);

-- Tasks (ADR-0011): one-off work in a real category, scored in one quarter.
-- `meeting_id` is set when the task was part of a meeting's plan; otherwise
-- it was added later, on `added_on`.
CREATE TABLE tasks (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  added_on TEXT NOT NULL CHECK (added_on GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  meeting_id TEXT REFERENCES meetings (id),
  created_at TEXT NOT NULL,
  device_id TEXT NOT NULL
) STRICT;

-- The newest version of a task (by `recorded_at`, then `id`) is the task.
-- Carrying a task forward is a version with the next quarter; dropping one is
-- a version with status 'dropped' and a reason.
CREATE TABLE task_versions (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  task_id TEXT NOT NULL REFERENCES tasks (id),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  category_id TEXT NOT NULL REFERENCES categories (id),
  priority TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('High', 'Medium', 'Low')),
  -- 'YYYY-Qn': the quarter the task is scored in. With no due date, the
  -- deadline is that quarter's end.
  quarter TEXT NOT NULL CHECK (quarter GLOB '[0-9][0-9][0-9][0-9]-Q[1-4]'),
  due_on TEXT CHECK (due_on GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'dropped')),
  done_on TEXT CHECK (done_on GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  reason TEXT,
  meeting_id TEXT REFERENCES meetings (id),
  recorded_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  CHECK ((status = 'done') = (done_on IS NOT NULL)),
  CHECK (status <> 'dropped' OR reason IS NOT NULL),
  CHECK (meeting_id IS NULL OR reason IS NOT NULL)
) STRICT;

CREATE INDEX task_versions_by_task ON task_versions (task_id, recorded_at);

-- The quarter's focus category (ADR-0006). Newest per quarter wins; a NULL
-- category clears the focus.
CREATE TABLE focus_choices (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  quarter TEXT NOT NULL CHECK (quarter GLOB '[0-9][0-9][0-9][0-9]-Q[1-4]'),
  category_id TEXT REFERENCES categories (id),
  reason TEXT,
  meeting_id TEXT REFERENCES meetings (id),
  recorded_at TEXT NOT NULL,
  device_id TEXT NOT NULL
) STRICT;

-- Felt scores (ADR-0010): given first and blind at a meeting, overall, then by
-- category, then by goal. Once entered, locked: triggers refuse any change.
-- The scale is not settled yet, so the score is not range-checked here.
CREATE TABLE felt_scores (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  meeting_id TEXT NOT NULL REFERENCES meetings (id),
  scope TEXT NOT NULL CHECK (scope IN ('overall', 'category', 'goal')),
  category_id TEXT REFERENCES categories (id),
  goal_id TEXT REFERENCES goals (id),
  score REAL NOT NULL,
  entered_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  CHECK (
    (scope = 'overall' AND category_id IS NULL AND goal_id IS NULL)
    OR (scope = 'category' AND category_id IS NOT NULL AND goal_id IS NULL)
    OR (scope = 'goal' AND goal_id IS NOT NULL AND category_id IS NULL)
  )
) STRICT;

CREATE UNIQUE INDEX felt_scores_once
ON felt_scores (meeting_id, scope, coalesce(category_id, ''), coalesce(goal_id, ''));

-- The app's own untouched copy of every report (ADR-0002), so a report the user
-- deleted or rewrote can be written out again. Never changed.
CREATE TABLE reports (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  meeting_id TEXT NOT NULL UNIQUE REFERENCES meetings (id),
  file_name TEXT NOT NULL,
  markdown TEXT NOT NULL,
  written_at TEXT NOT NULL,
  device_id TEXT NOT NULL
) STRICT;

-- Append-only: every table above whose rows are history or locked.
CREATE TRIGGER categories_no_update BEFORE UPDATE ON categories BEGIN SELECT RAISE(ABORT, 'Categories are never edited; add a version.'); END;
CREATE TRIGGER categories_no_delete BEFORE DELETE ON categories BEGIN SELECT RAISE(ABORT, 'Categories are never deleted; retire them.'); END;
CREATE TRIGGER category_versions_no_update BEFORE UPDATE ON category_versions BEGIN SELECT RAISE(ABORT, 'Old versions are kept as they were.'); END;
CREATE TRIGGER category_versions_no_delete BEFORE DELETE ON category_versions BEGIN SELECT RAISE(ABORT, 'Old versions are kept as they were.'); END;
CREATE TRIGGER goals_no_update BEFORE UPDATE ON goals BEGIN SELECT RAISE(ABORT, 'Goals are never edited; add a version.'); END;
CREATE TRIGGER goals_no_delete BEFORE DELETE ON goals BEGIN SELECT RAISE(ABORT, 'Goals are never deleted; retire them.'); END;
CREATE TRIGGER goal_versions_no_update BEFORE UPDATE ON goal_versions BEGIN SELECT RAISE(ABORT, 'Old versions are kept as they were.'); END;
CREATE TRIGGER goal_versions_no_delete BEFORE DELETE ON goal_versions BEGIN SELECT RAISE(ABORT, 'Old versions are kept as they were.'); END;
CREATE TRIGGER check_ins_no_update BEFORE UPDATE ON check_ins BEGIN SELECT RAISE(ABORT, 'Check-ins are never edited; log a correction.'); END;
CREATE TRIGGER check_ins_no_delete BEFORE DELETE ON check_ins BEGIN SELECT RAISE(ABORT, 'Check-ins are never deleted; log a correction.'); END;
CREATE TRIGGER signals_no_update BEFORE UPDATE ON signals BEGIN SELECT RAISE(ABORT, 'Signals are never edited; add a version.'); END;
CREATE TRIGGER signals_no_delete BEFORE DELETE ON signals BEGIN SELECT RAISE(ABORT, 'Signals are never deleted; retire them.'); END;
CREATE TRIGGER signal_versions_no_update BEFORE UPDATE ON signal_versions BEGIN SELECT RAISE(ABORT, 'Old versions are kept as they were.'); END;
CREATE TRIGGER signal_versions_no_delete BEFORE DELETE ON signal_versions BEGIN SELECT RAISE(ABORT, 'Old versions are kept as they were.'); END;
CREATE TRIGGER signal_ratings_no_update BEFORE UPDATE ON signal_ratings BEGIN SELECT RAISE(ABORT, 'Ratings are never edited; log a correction.'); END;
CREATE TRIGGER signal_ratings_no_delete BEFORE DELETE ON signal_ratings BEGIN SELECT RAISE(ABORT, 'Ratings are never deleted; log a correction.'); END;
CREATE TRIGGER tasks_no_update BEFORE UPDATE ON tasks BEGIN SELECT RAISE(ABORT, 'Tasks are never edited; add a version.'); END;
CREATE TRIGGER tasks_no_delete BEFORE DELETE ON tasks BEGIN SELECT RAISE(ABORT, 'Tasks are never deleted; drop them.'); END;
CREATE TRIGGER task_versions_no_update BEFORE UPDATE ON task_versions BEGIN SELECT RAISE(ABORT, 'Old versions are kept as they were.'); END;
CREATE TRIGGER task_versions_no_delete BEFORE DELETE ON task_versions BEGIN SELECT RAISE(ABORT, 'Old versions are kept as they were.'); END;
CREATE TRIGGER focus_choices_no_update BEFORE UPDATE ON focus_choices BEGIN SELECT RAISE(ABORT, 'Focus choices are never edited; choose again.'); END;
CREATE TRIGGER focus_choices_no_delete BEFORE DELETE ON focus_choices BEGIN SELECT RAISE(ABORT, 'Focus choices are never deleted; choose again.'); END;
CREATE TRIGGER felt_scores_locked_update BEFORE UPDATE ON felt_scores BEGIN SELECT RAISE(ABORT, 'Felt scores lock once entered.'); END;
CREATE TRIGGER felt_scores_locked_delete BEFORE DELETE ON felt_scores BEGIN SELECT RAISE(ABORT, 'Felt scores lock once entered.'); END;
CREATE TRIGGER reports_no_update BEFORE UPDATE ON reports BEGIN SELECT RAISE(ABORT, 'A report copy is never changed.'); END;
CREATE TRIGGER reports_no_delete BEFORE DELETE ON reports BEGIN SELECT RAISE(ABORT, 'A report copy is never deleted.'); END;
