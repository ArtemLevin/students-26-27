-- Prepared versions never appear in the obligations or in the recalculation queue.
CREATE TABLE checklist_versions (
  checklist_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision > 0),
  fingerprint TEXT NOT NULL,
  document TEXT NOT NULL CHECK(json_valid(document)),
  pdf BLOB NOT NULL,
  PRIMARY KEY(checklist_id,revision)
) STRICT;

CREATE TABLE checklist_issues (
  checklist_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  confirmation TEXT NOT NULL CHECK(json_valid(confirmation)),
  FOREIGN KEY(checklist_id,revision) REFERENCES checklist_versions(checklist_id,revision)
) STRICT;

CREATE TABLE checklist_days (
  checklist_id TEXT NOT NULL REFERENCES checklist_issues(checklist_id),
  day_index INTEGER NOT NULL CHECK(day_index >= 0),
  assignment_id TEXT NOT NULL UNIQUE REFERENCES assignments(id),
  PRIMARY KEY(checklist_id,day_index)
) STRICT;
PRAGMA user_version=2;
