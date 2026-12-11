-- The trajectory by area, and stepping stones in two stages (ADR-0025). The
-- vision and each mark keep one whole-life line, and can now have one line
-- per area under it. A stepping stone belongs to a stage: 'near', from now to
-- the 5-year mark, or 'far', from the 5-year to the 10-year mark, and a stage
-- holds three live stones at most. The rules at the top of 0001 hold here too.

-- The area a vision or mark speaks for; none for the whole-life line.
ALTER TABLE trajectory_items ADD COLUMN category_id TEXT REFERENCES categories (id);
-- A stepping stone's stage; none for the vision and the marks.
ALTER TABLE trajectory_items ADD COLUMN stage TEXT CHECK (stage IN ('near', 'far'));

-- Every stone so far led to the 5-year mark: the near stage. The identity
-- rows are never edited, so the guard steps aside for this one backfill and
-- comes back exactly as it was.
DROP TRIGGER trajectory_items_no_update;
UPDATE trajectory_items SET stage = 'near' WHERE kind = 'stepping-stone';
CREATE TRIGGER trajectory_items_no_update BEFORE UPDATE ON trajectory_items BEGIN SELECT RAISE(ABORT, 'The trajectory is never edited; add a version.'); END;

CREATE TRIGGER trajectory_items_stage BEFORE INSERT ON trajectory_items
WHEN (NEW.kind = 'stepping-stone') <> (NEW.stage IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'Only a stepping stone has a stage, and every stepping stone needs one.'); END;

-- One whole-life line and one line per area, for the vision and each mark.
DROP INDEX trajectory_items_one_each;
CREATE UNIQUE INDEX trajectory_items_one_each ON trajectory_items (kind, coalesce(category_id, ''))
WHERE kind <> 'stepping-stone';

-- Three live stones a stage, at most. Only a stone becoming live is refused
-- (a new one, or one brought back); an edit to a live stone never is, so
-- stones laid before this rule stay valid and editable.
CREATE TRIGGER stepping_stones_three_a_stage BEFORE INSERT ON trajectory_versions
WHEN NEW.retired = 0
  AND (SELECT kind FROM trajectory_items WHERE id = NEW.item_id) = 'stepping-stone'
  AND coalesce((
    SELECT v.retired FROM trajectory_versions v WHERE v.item_id = NEW.item_id
    ORDER BY v.effective_on DESC, v.recorded_at DESC, v.id DESC LIMIT 1
  ), 1) = 1
  AND (
    SELECT count(*) FROM trajectory_items t
    WHERE t.kind = 'stepping-stone'
      AND t.id <> NEW.item_id
      AND t.stage = (SELECT stage FROM trajectory_items WHERE id = NEW.item_id)
      AND (
        SELECT v.retired FROM trajectory_versions v WHERE v.item_id = t.id
        ORDER BY v.effective_on DESC, v.recorded_at DESC, v.id DESC LIMIT 1
      ) = 0
  ) >= 3
BEGIN SELECT RAISE(ABORT, 'A stage holds three stepping stones at most.'); END;
