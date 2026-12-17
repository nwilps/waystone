-- A Signal can be retired with no reason outside a meeting (ADR-0036): it is
-- the weather of a life, never scored, so stopping one asks no why. A change
-- at a meeting still needs one, and every other rule on its versions stands.
-- SQLite can't drop a single CHECK, so the table is made again: the same
-- columns in the same order, every row copied as it was, and its guards put
-- back. Nothing refers to these rows, and dropping a table fires no trigger.

CREATE TABLE signal_versions_new (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  signal_id TEXT NOT NULL REFERENCES signals (id),
  effective_on TEXT NOT NULL CHECK (effective_on GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  retired INTEGER NOT NULL DEFAULT 0 CHECK (retired IN (0, 1)),
  reason TEXT,
  meeting_id TEXT REFERENCES meetings (id),
  recorded_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  CHECK (meeting_id IS NULL OR reason IS NOT NULL)
) STRICT;

INSERT INTO signal_versions_new (id, signal_id, effective_on, name, retired, reason, meeting_id, recorded_at, device_id)
SELECT id, signal_id, effective_on, name, retired, reason, meeting_id, recorded_at, device_id FROM signal_versions;

DROP TABLE signal_versions;
ALTER TABLE signal_versions_new RENAME TO signal_versions;

CREATE TRIGGER signal_versions_no_update BEFORE UPDATE ON signal_versions BEGIN SELECT RAISE(ABORT, 'Old versions are kept as they were.'); END;
CREATE TRIGGER signal_versions_no_delete BEFORE DELETE ON signal_versions BEGIN SELECT RAISE(ABORT, 'Old versions are kept as they were.'); END;
