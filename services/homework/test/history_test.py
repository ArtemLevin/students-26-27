"""Run with python -m unittest discover -s services/homework/test -p history_test.py."""
import tempfile
import unittest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import history


class StagingTest(unittest.TestCase):
    def test_isolation_and_rollback(self):
        with tempfile.TemporaryDirectory() as folder:
            db = history.open_history(Path(folder))
            try:
                row = dict(cabinet="A", review="r", reviewHash="a"*64, source="q",
                           sourceHash="b"*64, items=[dict(ordinal=1, state="unknown", sha256="c"*64)])
                batch = dict(version=1, revision="a"*40, reviews=[row])
                original = history.apply(db, batch)
                self.assertEqual(original, history.apply(db, batch))
                row["cabinet"] = "B"
                other = history.apply(db, batch)
                self.assertNotEqual(original, other)
                row["items"][0]["state"] = "graded"
                with self.assertRaises(ValueError):
                    history.apply(db, batch)
                with db:
                    db.execute("DELETE FROM batches WHERE id=?", (original,))
                self.assertEqual(db.execute("SELECT cabinet,state FROM evidence").fetchall(),
                                 [("B", "unknown")])
            finally:
                db.close()
