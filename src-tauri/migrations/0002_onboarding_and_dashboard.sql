-- What the onboarding and the dashboard record (ADR-0012, ADR-0014, ADR-0015,
-- ADR-0016). The rules at the top of 0001 hold here too: random text IDs and
-- a device ID on every row that will sync, append-only history, local days.
--
-- Room left for later: time-capsule questions (ADR-0016) will be a table of
-- their own, and the question-pool draws (ADR-0004) another. Nothing below
-- depends on either.

-- The user's name and birthday (ADR-0016), and later anything else about the
-- user that should travel between devices. Unlike `settings`, these sync, so
-- a change is a new row and the newest per key wins.
CREATE TABLE profile_entries (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  key TEXT NOT NULL CHECK (length(key) > 0),
  value TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  CHECK (key <> 'name' OR length(trim(value)) > 0),
  CHECK (key <> 'birthday' OR value GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]')
) STRICT;

CREATE INDEX profile_entries_by_key ON profile_entries (key, recorded_at);

CREATE VIEW profile_current AS
SELECT p.*
FROM profile_entries p
WHERE NOT EXISTS (
  SELECT 1 FROM profile_entries n
  WHERE n.key = p.key
    AND (n.recorded_at > p.recorded_at OR (n.recorded_at = p.recorded_at AND n.id > p.id))
);

-- Where a meeting has got to (ADR-0014): one row each time the user reaches a
-- step. The newest is where an unfinished meeting reopens; the first and last
-- give its duration. The onboarding is the first yearly meeting (ADR-0012).
CREATE TABLE meeting_steps (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  meeting_id TEXT NOT NULL REFERENCES meetings (id),
  step TEXT NOT NULL CHECK (length(step) > 0),
  reached_at TEXT NOT NULL,
  device_id TEXT NOT NULL
) STRICT;

CREATE INDEX meeting_steps_by_meeting ON meeting_steps (meeting_id, reached_at);

-- The user's answers to a meeting's prompts, saved as they type (ADR-0003).
-- An answer is kept with the prompt exactly as it was asked, so a report can
-- quote both even after the prompt files change. Editable while the meeting
-- is open; fixed once it finishes.
CREATE TABLE meeting_answers (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  meeting_id TEXT NOT NULL REFERENCES meetings (id),
  bucket TEXT NOT NULL,
  prompt TEXT NOT NULL CHECK (length(trim(prompt)) > 0),
  answer TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  UNIQUE (meeting_id, prompt)
) STRICT;

-- Memories (ADR-0012): one line per moment. Editable while the meeting is
-- open; fixed once it finishes.
CREATE TABLE memories (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  meeting_id TEXT NOT NULL REFERENCES meetings (id),
  text TEXT NOT NULL CHECK (length(trim(text)) > 0 AND instr(text, char(10)) = 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  device_id TEXT NOT NULL
) STRICT;

CREATE INDEX memories_by_meeting ON memories (meeting_id, created_at);

CREATE TRIGGER meeting_answers_fixed_update BEFORE UPDATE ON meeting_answers
WHEN (SELECT finished_at FROM meetings WHERE id = OLD.meeting_id) IS NOT NULL
  OR NEW.meeting_id IS NOT OLD.meeting_id OR NEW.prompt IS NOT OLD.prompt
BEGIN SELECT RAISE(ABORT, 'Answers are kept as they were once the meeting is over.'); END;
CREATE TRIGGER meeting_answers_fixed_delete BEFORE DELETE ON meeting_answers
BEGIN SELECT RAISE(ABORT, 'Answers are never deleted.'); END;
CREATE TRIGGER memories_fixed_update BEFORE UPDATE ON memories
WHEN (SELECT finished_at FROM meetings WHERE id = OLD.meeting_id) IS NOT NULL
  OR NEW.meeting_id IS NOT OLD.meeting_id
BEGIN SELECT RAISE(ABORT, 'Memories are kept as they were once the meeting is over.'); END;
CREATE TRIGGER memories_fixed_delete BEFORE DELETE ON memories
WHEN (SELECT finished_at FROM meetings WHERE id = OLD.meeting_id) IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'Memories are kept as they were once the meeting is over.'); END;

-- Felt scores are 0 to 100 (ADR-0012), checked by the app: SQLite can't add a
-- CHECK to an existing table. The optional line on why is entered with the
-- score and locks with it.
ALTER TABLE felt_scores ADD COLUMN note TEXT;

-- The trajectory (ADR-0012, ADR-0016): the 30-year vision, the 10-year and
-- 5-year marks, and the stepping stones. Like categories and goals, an
-- identity row that never changes and dated versions with reasons.
CREATE TABLE trajectory_items (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  kind TEXT NOT NULL CHECK (kind IN ('vision', 'ten-year', 'five-year', 'stepping-stone')),
  created_at TEXT NOT NULL,
  device_id TEXT NOT NULL
) STRICT;

-- One vision, one 10-year mark and one 5-year mark; any number of stones.
CREATE UNIQUE INDEX trajectory_items_one_each ON trajectory_items (kind) WHERE kind <> 'stepping-stone';

CREATE TABLE trajectory_versions (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  item_id TEXT NOT NULL REFERENCES trajectory_items (id),
  effective_on TEXT NOT NULL CHECK (effective_on GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  text TEXT NOT NULL CHECK (length(trim(text)) > 0),
  -- The order of the stepping stones, nearest first. Unused for the others.
  position INTEGER NOT NULL DEFAULT 0,
  retired INTEGER NOT NULL DEFAULT 0 CHECK (retired IN (0, 1)),
  reason TEXT,
  meeting_id TEXT REFERENCES meetings (id),
  recorded_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  CHECK (retired = 0 OR reason IS NOT NULL),
  CHECK (meeting_id IS NULL OR reason IS NOT NULL)
) STRICT;

CREATE INDEX trajectory_versions_by_item ON trajectory_versions (item_id, effective_on, recorded_at);

-- Text still being typed that will become dated history once it settles
-- (ADR-0014), so a crash mid-sentence loses nothing. Local only, editable.
CREATE TABLE drafts (
  key TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TRIGGER trajectory_items_no_update BEFORE UPDATE ON trajectory_items BEGIN SELECT RAISE(ABORT, 'The trajectory is never edited; add a version.'); END;
CREATE TRIGGER trajectory_items_no_delete BEFORE DELETE ON trajectory_items BEGIN SELECT RAISE(ABORT, 'The trajectory is never deleted; retire a stone.'); END;
CREATE TRIGGER trajectory_versions_no_update BEFORE UPDATE ON trajectory_versions BEGIN SELECT RAISE(ABORT, 'Old versions are kept as they were.'); END;
CREATE TRIGGER trajectory_versions_no_delete BEFORE DELETE ON trajectory_versions BEGIN SELECT RAISE(ABORT, 'Old versions are kept as they were.'); END;
CREATE TRIGGER profile_entries_no_update BEFORE UPDATE ON profile_entries BEGIN SELECT RAISE(ABORT, 'Settings are changed by a new entry.'); END;
CREATE TRIGGER profile_entries_no_delete BEFORE DELETE ON profile_entries BEGIN SELECT RAISE(ABORT, 'Settings are changed by a new entry.'); END;
CREATE TRIGGER meeting_steps_no_update BEFORE UPDATE ON meeting_steps BEGIN SELECT RAISE(ABORT, 'Steps are recorded as they happened.'); END;
CREATE TRIGGER meeting_steps_no_delete BEFORE DELETE ON meeting_steps BEGIN SELECT RAISE(ABORT, 'Steps are recorded as they happened.'); END;
