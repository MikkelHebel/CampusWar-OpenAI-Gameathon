CREATE TABLE campus_membership (
  user_id TEXT PRIMARY KEY,
  team INTEGER CHECK(team IN (1, 2)),
  welcomed INTEGER NOT NULL DEFAULT 0
);
-- Prefer the Sunlit campus when a legacy player previously joined both maps.
INSERT OR IGNORE INTO campus_membership(user_id, team, welcomed)
SELECT p.key, json_extract(p.value, '$.team'), 1
FROM sunlit_world AS w, json_each(w.state, '$.people') AS p
WHERE json_extract(p.value, '$.team') IN (1, 2);
INSERT OR IGNORE INTO campus_membership(user_id, team, welcomed)
SELECT p.key, json_extract(p.value, '$.team'), 1
FROM campus_event AS w, json_each(w.state, '$.people') AS p
WHERE json_extract(p.value, '$.team') IN (1, 2);
