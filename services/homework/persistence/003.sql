-- Keep the source observation separate from every teacher decision.
CREATE TABLE review_batches (
  batch_id TEXT PRIMARY KEY,
  student_key TEXT NOT NULL,
  teacher_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  source TEXT NOT NULL CHECK(json_valid(source))
) STRICT;

CREATE TABLE review_candidates (
  batch_id TEXT NOT NULL REFERENCES review_batches(batch_id),
  assignment_id TEXT NOT NULL REFERENCES assignments(id),
  item_id TEXT NOT NULL,
  attempt_id TEXT,
  evidence_hash TEXT NOT NULL,
  suggestion_hash TEXT,
  initial_revision INTEGER NOT NULL CHECK(initial_revision >= 0),
  status TEXT NOT NULL,
  PRIMARY KEY(batch_id,item_id)
) STRICT;
CREATE INDEX review_by_attempt ON review_candidates(assignment_id,attempt_id,initial_revision);

CREATE TABLE review_decisions (
  batch_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  event_id TEXT NOT NULL UNIQUE REFERENCES audit(event_id),
  decision TEXT NOT NULL CHECK(json_valid(decision)),
  PRIMARY KEY(batch_id,item_id),
  FOREIGN KEY(batch_id,item_id) REFERENCES review_candidates(batch_id,item_id)
) STRICT;
PRAGMA user_version=3;
