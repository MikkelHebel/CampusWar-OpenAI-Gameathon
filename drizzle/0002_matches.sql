CREATE TABLE matches (
  map_id TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL,
  finished INTEGER NOT NULL DEFAULT 0,
  winner_clan_id TEXT,
  PRIMARY KEY (map_id, starts_at)
);
--> statement-breakpoint
CREATE TABLE match_entries (
  starts_at INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  map_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  clan_id TEXT,
  clan_name TEXT,
  PRIMARY KEY (starts_at, user_id)
);
--> statement-breakpoint
CREATE INDEX match_entries_map ON match_entries (map_id, starts_at);
--> statement-breakpoint
CREATE TABLE clan_match_wins (
  map_id TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  clan_id TEXT NOT NULL,
  PRIMARY KEY (map_id, starts_at)
);
--> statement-breakpoint
CREATE INDEX clan_wins_by_clan ON clan_match_wins (clan_id);
--> statement-breakpoint
CREATE INDEX matches_finished ON matches (finished, starts_at);
