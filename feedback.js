// Gutenberg owns the counters. Persist complete snapshots, never deltas or voter data.
const interval = 5 * 60_000;
const count = (n) => Number.isSafeInteger(n) && n >= 0;

function snapshot({ views, up, down }) {
  if (!count(up) || !count(down) || !Array.isArray(views))
    throw Error("Invalid feedback");
  let previous = Infinity;
  return {
    up,
    down,
    views: views.map(({ hour, viewedAt, count: n }) => {
      const timestamp = viewedAt ?? hour;
      if (
        !count(timestamp) ||
        timestamp > 8640000000000000 ||
        timestamp > previous ||
        !count(n) ||
        (viewedAt === undefined
          ? hour % 3600000
          : hour !== undefined || !count(viewedAt))
      )
        throw Error("Invalid view count");
      previous = timestamp;
      if (viewedAt !== undefined) return { viewedAt, count: n };
      return { hour, count: n };
    }),
  };
}

export function feedbackSync(db, publisher) {
  const target = publisher.target;
  let closed = false,
    active,
    queued = false;
  async function sync() {
    const rows = await db
      .prepare("SELECT id FROM publications WHERE target=? ORDER BY id")
      .all(target);
    for (let i = 0; i < rows.length && !closed; i += 32) {
      const ids = rows.slice(i, i + 32).map((r) => r.id);
      const data = await publisher.transfer({
        operation: "feedback_batch",
        ids,
      });
      const batch = ids.map((id) => snapshot(data[id]));
      const saved = Date.now();
      for (const [index, id] of ids.entries()) {
        if (closed) return;
        await db
          .prepare(
            `INSERT INTO feedback_cache(id,target,saved,data)
          VALUES(?,?,?,?) ON CONFLICT(id,target) DO UPDATE SET
          saved=excluded.saved,data=excluded.data`,
          )
          .run(id, target, saved, JSON.stringify(batch[index]));
      }
    }
  }
  function schedule() {
    if (closed) return;
    if (active) {
      queued = true;
      return;
    }
    active = sync()
      .catch(() =>
        console.warn("Feedback sync failed. Keeping previous counts."),
      )
      .finally(() => {
        active = null;
        if (queued) {
          queued = false;
          schedule();
        }
      });
  }
  const timer = setInterval(schedule, interval).unref();
  schedule();
  return {
    schedule,
    async read(id) {
      const row = await db
        .prepare(
          "SELECT saved,data FROM feedback_cache WHERE id=? AND target=?",
        )
        .get(id, target);
      if (!row) return null;
      return {
        ...JSON.parse(row.data),
        syncedAt: row.saved,
        stale: Date.now() - row.saved > interval + 60_000,
      };
    },
    close() {
      closed = true;
      clearInterval(timer);
    },
  };
}
