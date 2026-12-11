-- Memories, as ADR-0024 has them: one sentence each, at most 240 characters,
-- always with the year they belong to. A meeting asks for them at memory
-- prompts drawn when it starts; a memory can also be added from the
-- dashboard, with no meeting at all; and any memory can be kept out of the
-- dashboard's memory of the day. The rules at the top of 0001 hold here too:
-- random text IDs and a device ID on every row that will sync.

-- Where a meeting's memory prompts fall, and the kind of memory each one
-- nudges toward. Drawn once, when the meeting starts, and kept like the
-- question draw (0003), so a meeting reopened later asks at the same spots.
CREATE TABLE memory_spots (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  meeting_id TEXT NOT NULL REFERENCES meetings (id),
  -- After which question or reflection, counting from 0.
  position INTEGER NOT NULL CHECK (position >= 0),
  nudge TEXT NOT NULL CHECK (length(trim(nudge)) > 0),
  drawn_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  UNIQUE (meeting_id, position)
) STRICT;

CREATE TRIGGER memory_spots_no_update BEFORE UPDATE ON memory_spots BEGIN SELECT RAISE(ABORT, 'A memory prompt is kept as it was drawn.'); END;
CREATE TRIGGER memory_spots_no_delete BEFORE DELETE ON memory_spots BEGIN SELECT RAISE(ABORT, 'A memory prompt is kept as it was drawn.'); END;

-- SQLite can't let a NOT NULL column take nulls, so `memories` is rebuilt:
-- the meeting becomes optional, and each memory gains its year, the prompt it
-- answered and whether it may appear on the dashboard. Every existing memory
-- keeps its ID and words, and takes the year of the meeting it came from.
CREATE TABLE memories_new (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  -- Null for a memory added from the dashboard.
  meeting_id TEXT REFERENCES meetings (id),
  spot_id TEXT REFERENCES memory_spots (id),
  text TEXT NOT NULL CHECK (length(trim(text)) > 0 AND instr(text, char(10)) = 0),
  year INTEGER NOT NULL CHECK (year BETWEEN 1900 AND 2999),
  on_dashboard INTEGER NOT NULL DEFAULT 1 CHECK (on_dashboard IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  CHECK (spot_id IS NULL OR meeting_id IS NOT NULL)
) STRICT;

INSERT INTO memories_new (id, meeting_id, spot_id, text, year, on_dashboard, created_at, updated_at, device_id)
SELECT m.id, m.meeting_id, NULL, m.text, CAST(substr(g.period_end, 1, 4) AS INTEGER), 1, m.created_at, m.updated_at, m.device_id
FROM memories m JOIN meetings g ON g.id = m.meeting_id;

DROP TRIGGER memories_fixed_update;
DROP TRIGGER memories_fixed_delete;
DROP INDEX memories_by_meeting;
DROP TABLE memories;
ALTER TABLE memories_new RENAME TO memories;

CREATE INDEX memories_by_meeting ON memories (meeting_id, created_at);
-- One memory per prompt.
CREATE UNIQUE INDEX memories_one_per_spot ON memories (spot_id) WHERE spot_id IS NOT NULL;

-- Where a memory came from never changes.
CREATE TRIGGER memories_same_source BEFORE UPDATE ON memories
WHEN NEW.meeting_id IS NOT OLD.meeting_id OR NEW.spot_id IS NOT OLD.spot_id
BEGIN SELECT RAISE(ABORT, 'Where a memory came from stays as it was.'); END;

-- A meeting's memories are fixed once it is over, apart from whether they may
-- appear on the dashboard. A memory from the dashboard stays editable.
CREATE TRIGGER memories_fixed_update BEFORE UPDATE ON memories
WHEN OLD.meeting_id IS NOT NULL
  AND (SELECT finished_at FROM meetings WHERE id = OLD.meeting_id) IS NOT NULL
  AND (NEW.text IS NOT OLD.text OR NEW.year IS NOT OLD.year)
BEGIN SELECT RAISE(ABORT, 'Memories are kept as they were once the meeting is over.'); END;
CREATE TRIGGER memories_fixed_delete BEFORE DELETE ON memories
WHEN OLD.meeting_id IS NOT NULL
  AND (SELECT finished_at FROM meetings WHERE id = OLD.meeting_id) IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'Memories are kept as they were once the meeting is over.'); END;

-- One sentence: at most 240 characters. Checked from here on, so a longer
-- memory written before this rule is kept as it was.
CREATE TRIGGER memories_one_sentence BEFORE INSERT ON memories
WHEN length(NEW.text) > 240
BEGIN SELECT RAISE(ABORT, 'A memory is one sentence: 240 characters at most.'); END;
CREATE TRIGGER memories_one_sentence_edit BEFORE UPDATE OF text ON memories
WHEN length(NEW.text) > 240 AND NEW.text IS NOT OLD.text
BEGIN SELECT RAISE(ABORT, 'A memory is one sentence: 240 characters at most.'); END;
