CREATE TABLE live_world (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL,
  scored_at INTEGER NOT NULL,
  winner_clan_id TEXT
);
--> statement-breakpoint
CREATE TABLE player_profiles (
  user_id TEXT PRIMARY KEY NOT NULL,
  username TEXT NOT NULL,
  changed_at INTEGER NOT NULL
);
