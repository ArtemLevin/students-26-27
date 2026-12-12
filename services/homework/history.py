"""Private, reversible evidence batches. No production store imports or grading."""
import argparse
import hashlib
import json
import re
import sqlite3
from pathlib import Path


def validate(batch):
    if batch.get("version") != 1 or not re.fullmatch("[0-9a-f]{40}", batch["revision"]):
        raise ValueError("Invalid source revision")
    seen = set()
    for r in batch["reviews"]:
        pupil, path = r["cabinet"], r["review"]
        if (pupil, path) in seen or not pupil or not path:
            raise ValueError("Repeated review")
        seen.add((pupil, path))
        for k in ("reviewHash", "sourceHash"):
            if k == "sourceHash" and r["source"] is None and r[k] is None:
                continue
            if not re.fullmatch("[0-9a-f]{64}", r[k]):
                raise ValueError("Missing fingerprint")
        if r["source"] is None:
            if r["items"] or r["sourceHash"] is not None:
                raise ValueError("Unlinked evidence must remain at document level")
            continue
        if not r["items"]:
            raise ValueError("Missing exercise inventory")
        for i, item in enumerate(r["items"], 1):
            if item["ordinal"] != i or item["state"] not in {
                "unknown", "not_shown", "comment", "correct_answer", "needs_explanation"
            }:
                raise ValueError("Invalid observation")
            if not re.fullmatch("[0-9a-f]{64}", item["sha256"]):
                raise ValueError("Invalid exercise hash")
    if not seen:
        raise ValueError("Empty batch")


def apply(db, batch):
    validate(batch)
    raw = json.dumps(batch, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    key = hashlib.sha256(raw.encode()).hexdigest()
    with db:
        db.execute("INSERT OR IGNORE INTO batches VALUES (?,?)", (key, raw))
        for r in batch["reviews"]:
            for item in r["items"]:
                db.execute("INSERT OR IGNORE INTO evidence VALUES (?,?,?,?,?)",
                           (key, r["cabinet"], r["review"], item["ordinal"], item["state"]))
    return key


def open_history(folder):
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    file = folder / "history-preview.sqlite"
    if file.is_symlink():
        raise ValueError("Unexpected symlink")
    if not file.exists():
        file.touch(mode=0o600, exist_ok=False)
    db = sqlite3.connect(file)
    db.execute("PRAGMA foreign_keys=ON")
    db.executescript("""
        CREATE TABLE IF NOT EXISTS batches(id TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS evidence(
          batch TEXT REFERENCES batches(id) ON DELETE CASCADE,
          cabinet TEXT, review TEXT, ordinal INTEGER, state TEXT NOT NULL,
          PRIMARY KEY(batch,cabinet,review,ordinal));
    """)
    return db


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("action", choices=["stage", "undo", "show"])
    parser.add_argument("value", help="JSON file for stage, batch hash otherwise")
    args = parser.parse_args()
    db = open_history(args.folder)
    try:
        if args.action == "stage":
            print(apply(db, json.loads(Path(args.value).read_text(encoding="utf-8-sig"))))
        elif args.action == "undo":
            with db:
                print(db.execute("DELETE FROM batches WHERE id=?", (args.value,)).rowcount)
        else:
            row = db.execute("SELECT payload FROM batches WHERE id=?", (args.value,)).fetchone()
            if row is None:
                raise SystemExit("Batch not found")
            print(json.dumps(json.loads(row[0]), ensure_ascii=True))
    finally:
        db.close()


if __name__ == "__main__":
    main()
