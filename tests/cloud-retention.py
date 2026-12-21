"""Exercise the actual Worker retention query against disposable SQLite."""
import re
import sqlite3
from pathlib import Path

worker = Path(__file__).resolve().parents[1] / "worker"
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript((worker / "schema.sql").read_text())
query = re.search(r"`(DELETE FROM copies WHERE ready=1.*?)`", (worker / "backup.mjs").read_text(), re.S)[1]


def add(identifier, device, day, created, ready=1):
    db.execute("INSERT INTO copies VALUES(?,?,?,?,1,?)", (identifier, device, day, created, ready))
    db.execute("INSERT INTO parts VALUES(?,0,x'42')", (identifier,))


for i in range(1, 32):
    add(str(i), "current", f"2026-03-{i:02}", i)
add("latest", "current", "2026-03-31", 32)
add("pending", "current", "2026-03-31", 33, 0)
add("previous", "old-password", "2026-03-01", 1)
db.execute(query, ("current", "current"))
expected = {str(i) for i in range(2, 31)} | {"latest", "pending", "previous"}
for table in ("copies", "parts"):
    assert {row[0] for row in db.execute(f"SELECT id FROM {table}")} == expected
print("30 daily copies retained, including the verified replacement. Other series and pending upload intact.")
