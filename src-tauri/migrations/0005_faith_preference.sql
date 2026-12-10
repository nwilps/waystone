-- The faith and spirituality preference (ADR-0021). It is about the user and
-- travels between devices, so it lives in `profile_entries` beside the name
-- and birthday, under two keys: 'faith' ('none', 'spiritual' or 'faith') and
-- 'tradition' (a tradition's tag, such as 'christian', or '' for none in
-- particular). A change is a new entry; the newest per key wins. The rules at
-- the top of 0001 hold here too.
--
-- The table's own checks can't change without rebuilding it, so these
-- triggers keep the two new keys' values sound.

CREATE TRIGGER profile_entries_faith_value BEFORE INSERT ON profile_entries
WHEN NEW.key = 'faith' AND NEW.value NOT IN ('none', 'spiritual', 'faith')
BEGIN SELECT RAISE(ABORT, 'That faith preference is not one Waystone knows.'); END;

CREATE TRIGGER profile_entries_tradition_value BEFORE INSERT ON profile_entries
WHEN NEW.key = 'tradition' AND NEW.value <> '' AND (NEW.value GLOB '*[^a-z0-9-]*' OR NEW.value GLOB '-*')
BEGIN SELECT RAISE(ABORT, 'A tradition is a short lowercase tag.'); END;
