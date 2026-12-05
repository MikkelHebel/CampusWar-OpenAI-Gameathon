ALTER TABLE groups ADD COLUMN color TEXT CHECK (color IS NULL OR
  (length(color) = 7 AND substr(color, 1, 1) = '#' AND substr(color, 2) NOT GLOB '*[^0-9a-f]*'));
--> statement-breakpoint
ALTER TABLE match_entries ADD COLUMN clan_color TEXT;
