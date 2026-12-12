CREATE TABLE assignments (
  id TEXT PRIMARY KEY,
  student_key TEXT NOT NULL,
  subject TEXT NOT NULL,
  issued_at INTEGER NOT NULL
) STRICT;
CREATE INDEX student_period ON assignments(student_key, subject, issued_at);

-- Revisions are append-only. A later correction keeps the original evidence.
CREATE TABLE revisions (
  assignment_id TEXT NOT NULL REFERENCES assignments(id),
  version INTEGER NOT NULL CHECK(version > 0),
  snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),
  PRIMARY KEY (assignment_id,version)
) STRICT;

CREATE TABLE audit (
  event_id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  actor TEXT NOT NULL,
  kind TEXT NOT NULL,
  occurred_at INTEGER NOT NULL,
  request_hash TEXT NOT NULL,
  UNIQUE (assignment_id,version),
  FOREIGN KEY (assignment_id,version) REFERENCES revisions(assignment_id,version)
) STRICT;

CREATE TABLE outbox (
  event_id TEXT PRIMARY KEY REFERENCES audit(event_id),
  processed INTEGER NOT NULL DEFAULT 0 CHECK(processed IN (0,1))
) STRICT;
PRAGMA application_id=1212239699;
PRAGMA user_version=1;
