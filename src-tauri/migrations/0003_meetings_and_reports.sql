-- What the quarterly and yearly meetings record (ADR-0004, ADR-0010,
-- ADR-0016). The rules at the top of 0001 hold here too: random text IDs and
-- a device ID on every row that will sync, append-only history, local days.
--
-- Meetings, steps, answers, Memories, felt scores and reports already have
-- their tables (0001, 0002). What is new is the question draw.

-- The random questions drawn for a meeting from its type's pool (ADR-0004,
-- ADR-0016). The draw is saved once, when the meeting starts, so a meeting
-- reopened later asks the same questions, and later draws can avoid recent
-- repeats. A question is kept by its text and bucket, like an answer, so a
-- changed pool file doesn't change what was asked.
CREATE TABLE question_draws (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  meeting_id TEXT NOT NULL REFERENCES meetings (id),
  position INTEGER NOT NULL CHECK (position >= 0),
  bucket TEXT NOT NULL,
  prompt TEXT NOT NULL CHECK (length(trim(prompt)) > 0),
  drawn_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  UNIQUE (meeting_id, prompt),
  UNIQUE (meeting_id, position)
) STRICT;

CREATE TRIGGER question_draws_no_update BEFORE UPDATE ON question_draws BEGIN SELECT RAISE(ABORT, 'A draw is kept as it was made.'); END;
CREATE TRIGGER question_draws_no_delete BEFORE DELETE ON question_draws BEGIN SELECT RAISE(ABORT, 'A draw is kept as it was made.'); END;

-- One meeting per kind and period: a quarter is reviewed once.
CREATE UNIQUE INDEX meetings_one_per_period ON meetings (kind, period_start);
