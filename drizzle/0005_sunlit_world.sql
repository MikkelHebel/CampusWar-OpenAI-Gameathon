CREATE TABLE sunlit_world (
  id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL,
  scored_at INTEGER NOT NULL,
  winner_clan_id TEXT
);
