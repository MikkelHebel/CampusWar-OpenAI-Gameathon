CREATE TABLE groups (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('lobby', 'clan')),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  owner_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX clans_name ON groups(lower(name)) WHERE kind = 'clan';
--> statement-breakpoint
CREATE TABLE members (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('lobby', 'clan')),
  user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  PRIMARY KEY (kind, user_id)
);
--> statement-breakpoint
CREATE INDEX members_group ON members(group_id);
