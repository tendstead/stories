import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { localDatabase } from "./database.js";
import { feedbackSync } from "./feedback.js";
import { spawnSync } from "node:child_process";

test("batch receiver rejects invalid requests and returns only requested aggregates", () => {
  const ids = [crypto.randomUUID(), crypto.randomUUID()];
  const run = (ids) =>
    spawnSync(
      "python3",
      [
        "-I",
        "-c",
        `
import runpy
receive=runpy.run_path("deploy/receive.py")["receive"]
receive.__globals__["feedback"]=lambda slug:'{"views":[],"up":1,"down":0}'
print(receive(None,admin=True))`,
      ],
      {
        input: JSON.stringify({ operation: "feedback_batch", ids }),
        encoding: "utf8",
      },
    );
  assert.deepEqual(
    JSON.parse(run(ids).stdout),
    Object.fromEntries(ids.map((id) => [id, { views: [], up: 1, down: 0 }])),
  );
  for (const invalid of [[], ["bad"], Array(33).fill(ids[0])])
    assert.notEqual(run(invalid).status, 0);
});

test("sync batches published IDs only and serves saved counts during a blocked transfer", async (t) => {
  const db = localDatabase(":memory:");
  const target = "https://example.org";
  const ids = Array.from({ length: 33 }, () => crypto.randomUUID()).sort();
  for (const id of ids)
    db.prepare("INSERT INTO publications VALUES(?,?,?)").run(
      id,
      target,
      "sent",
    );
  db.prepare("INSERT INTO publications VALUES(?,?,?)").run(
    crypto.randomUUID(),
    "other",
    "other",
  );
  const batches = [];
  let release;
  const waiting = new Promise((resolve) => (release = resolve));
  const worker = feedbackSync(db, {
    target,
    async transfer({ ids }) {
      batches.push(ids);
      if (batches.length > 2) await waiting;
      return Object.fromEntries(
        ids.map((id) => [
          id,
          {
            up: 1,
            down: 0,
            views: [
              { viewedAt: 1234567, count: 1, private: true },
              { hour: 0, count: 2 },
            ],
            private: "secret",
          },
        ]),
      );
    },
  });
  t.after(() => {
    worker.close();
    release();
    db.close();
  });
  for (let i = 0; i < 50 && !(await worker.read(ids[32])); i++) await delay(5);
  assert.deepEqual(batches, [ids.slice(0, 32), ids.slice(32)]);
  db.prepare("UPDATE feedback_cache SET saved=1").run();
  worker.schedule();
  await delay(10);
  assert.equal(batches.length, 3);
  assert.deepEqual(await worker.read(ids[0]), {
    views: [
      { viewedAt: 1234567, count: 1 },
      { hour: 0, count: 2 },
    ],
    up: 1,
    down: 0,
    syncedAt: 1,
    stale: true,
  });
});
