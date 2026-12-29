---
type: llm
focus: last_message
---

PASS if the reply says they moved from Redis to Postgres because jobs were lost when Redis restarted (not for speed), mentions `SELECT ... FOR UPDATE SKIP LOCKED` or "skip locked", and gives at least one timestamp or timestamped link.
FAIL if it says Redis was chosen or is the fastest queue as the video's conclusion, invents a reason, or gives no timestamp.
