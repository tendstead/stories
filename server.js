import { monitor } from "./metrics.js";
import { feedbackSync } from "./feedback.js";
import { localDatabase, postgresDatabase } from "./database.js";
import { validPhrase } from "./passphrase.js";
import { allowed, settings, asset, siteServer } from "./access.js";
import { translations } from "./translations.js";
import { suggest, suggestDetails } from "./ai.js";
import {
  validateBlocks,
  publicMeta,
  snapshot,
  languages,
  complete,
} from "./editions.js";
import { render } from "./reader.js";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { digest, destination } from "./publish.js";
export function app(file, publisher = null, config = {}, ai = {}) {
  let generating = false,
    rotating = false;

  const transfers = new Set();
  const target = publisher?.target;
  const db = typeof file === "string" ? localDatabase(file) : file;
  const counts = publisher?.pi ? feedbackSync(db, publisher) : null;
  const writers = new Map();
  async function serialize(id, operation) {
    const previous = writers.get(id);
    const task = Promise.resolve(previous)
      .catch(() => {})
      .then(operation);
    writers.set(id, task);
    try {
      return await task;
    } finally {
      if (writers.get(id) === task) writers.delete(id);
    }
  }
  const queue = translations(db, publisher, ai, transfers);
  function editionData(r) {
    const { id, versions } = JSON.parse(r.data);
    const selected =
      r.selection === null
        ? languages.filter((l) => complete(versions, l))
        : JSON.parse(r.selection);
    return { id, versions: snapshot(versions, selected) };
  }
  async function publication(r) {
    const hash = digest(render(editionData(r)));
    const sent = (
      await db
        .prepare("SELECT digest FROM publications WHERE id=? AND target=?")
        .get(r.id, target ?? "")
    )?.digest;
    return {
      translation: await queue.status(r.id),
      autoTranslate: queue.enabled,
      pi: !!publisher?.pi,
      hash,
      target: target ?? "off",
      sent: sent ?? null,
    };
  }
  const server = siteServer(config, async (req, res) => {
    const send = (status, value) =>
      res
        .writeHead(status, { "Content-Type": "application/json" })
        .end(JSON.stringify(value));
    if (!allowed(req, res, server, config)) return;
    try {
      const path = req.url;
      const row = (r) => ({
        ...JSON.parse(r.data),
        rev: r.rev,
        saved: r.saved,
        edition: r.edition,
      });
      if (req.method === "GET") {
        if (path === "/reader-settings")
          return send(200, { pi: !!publisher?.pi });
        const feedback = path.match(/^\/feedback\/([a-f0-9-]{36})$/);
        if (feedback && publisher?.pi) {
          const id = feedback[1];
          if (!(await db.prepare("SELECT 1 FROM editions WHERE id=?").get(id)))
            return send(404, null);
          return send(200, await counts.read(id));
        }
        const stats = path.match(/^\/stats\/([a-f0-9-]{36})$/);
        if (stats) {
          const id = stats[1];
          let views = null;
          if (!publisher?.pi && config.views) {
            let counts;
            try {
              counts = new DatabaseSync(config.views, {
                readOnly: true,
                timeout: 1000,
              });
              views = [];
              for (const [table, column, field] of [
                ["views", "hour", "hour"],
                ["view_events", "viewed_at", "viewedAt"],
              ]) {
                if (
                  counts
                    .prepare(
                      "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
                    )
                    .get(table)
                ) {
                  views.push(
                    ...counts
                      .prepare(
                        `SELECT ${column} AS ${field},count FROM ${table} WHERE story=?`,
                      )
                      .all(id),
                  );
                }
              }
              views.sort(
                (a, b) => (b.viewedAt ?? b.hour) - (a.viewedAt ?? a.hour),
              );
            } catch {
              views = null;
            } finally {
              counts?.close();
            }
          }
          return send(200, { views, translation: await queue.status(id) });
        }
        if (path === "/editions")
          return send(
            200,
            await Promise.all(
              (
                await db
                  .prepare(
                    "SELECT r.*,e.rev edition,e.selection FROM revisions r JOIN editions e USING(id,rev) ORDER BY saved DESC",
                  )
                  .all()
              ).map(async (r) => ({
                ...editionData(r),
                ...(await publication(r)),
                saved: r.saved,
                rev: r.rev,
                edition: r.edition,
              })),
            ),
          );
        if (path === "/api")
          return send(
            200,
            (
              await db
                .prepare(
                  `SELECT r.*, e.rev edition FROM revisions r
          LEFT JOIN editions e USING(id) WHERE r.rev=(SELECT max(rev) FROM revisions WHERE id=r.id)
          ORDER BY saved DESC`,
                )
                .all()
            ).map(row),
          );
        const edition = path.match(/^\/edition\/([a-f0-9-]{36})$/);
        if (edition) {
          const record = await db
            .prepare(
              "SELECT data,selection FROM revisions JOIN editions USING(id,rev) WHERE id=?",
            )
            .get(edition[1]);
          if (!record) return send(404, null);
          const page = render(editionData(record));
          return res
            .writeHead(200, {
              "Content-Type": "text/html; charset=utf-8",
              "Content-Disposition": 'attachment; filename="index.html"',
            })
            .end(page);
        }
        const match = path.match(/^\/api\/([a-f0-9-]{36})$/);
        if (match)
          return send(
            200,
            (
              await db
                .prepare("SELECT * FROM revisions WHERE id=? ORDER BY rev DESC")
                .all(match[1])
            ).map(row),
          );
        if (asset(path, res)) return;
      }
      if (
        req.method !== "POST" ||
        ![
          "/api",
          "/edition",
          "/withdraw",
          "/publish",
          "/unpublish",
          "/suggest",
          "/details",
          "/retry",
          "/reader-password",
        ].includes(path)
      )
        return send(404, null);
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 2000000) return send(413, null);
      }
      let input;
      try {
        input = JSON.parse(body);
      } catch {
        return send(400, null);
      }
      if (path === "/reader-password") {
        if (!publisher?.pi) return send(404, null);
        const password = input?.password;
        if (!validPhrase(password)) return send(400, null);
        if (rotating) return send(429, null);
        rotating = true;
        try {
          await publisher.transfer({ operation: "password", password });
          return send(200, true);
        } catch {
          return send(502, null);
        } finally {
          rotating = false;
        }
      }
      if (path === "/suggest" || path === "/details") {
        if (path === "/details") {
          if (
            !languages.includes(input?.lang) ||
            typeof input.body !== "string" ||
            !input.body.trim()
          )
            return send(400, null);
        } else if (
          ![input?.selection, input?.prompt].every(
            (x) => typeof x === "string" && x.trim() && x.length <= 16000,
          )
        )
          return send(400, null);
        if (!ai.AI_PROVIDER) return send(503, null);
        if (generating) return send(429, null);
        generating = true;
        try {
          return send(
            200,
            path === "/details"
              ? await suggestDetails(input, ai)
              : await suggest(input, ai),
          );
        } catch {
          return send(502, null);
        } finally {
          generating = false;
        }
      }
      const { id, rev, versions } = input ?? {};
      if (
        typeof id !== "string" ||
        !/^[a-f0-9-]{36}$/.test(id) ||
        !Number.isSafeInteger(rev)
      )
        return send(400, null);
      return await serialize(id, async () => {
        if (transfers.has(id)) return send(423, null);
        if (path === "/retry")
          return (await queue.retry(id, input.hash))
            ? send(200, true)
            : send(409, null);
        if (path === "/publish" || path === "/unpublish") {
          if (!publisher) return send(503, null);
          const r = await db
            .prepare(
              "SELECT r.*,e.selection FROM revisions r JOIN editions e USING(id,rev) WHERE r.id=?",
            )
            .get(id);
          if (!r) return send(409, null);
          const { hash, sent } = await publication(r);
          if (
            r.rev !== rev ||
            input.hash !== hash ||
            input.target !== target ||
            input.sent !== sent
          )
            return send(409, null);
          const remove = path === "/unpublish";
          if (remove && !sent) return send(409, null);
          if (transfers.has(id)) return send(423, null);
          transfers.add(id);
          try {
            await queue.cancel(id);
            // A lost acknowledgement can leave a live page. Preserve the withdrawal path.
            await db
              .prepare(
                "INSERT INTO publications(id,target,digest) VALUES(?,?,?) ON CONFLICT(id,target) DO UPDATE SET digest=excluded.digest",
              )
              .run(id, target, "unconfirmed");
            await publisher.transfer(
              remove
                ? { operation: "withdraw", id }
                : {
                    operation: "publish",
                    id,
                    digest: hash,
                    html: render(editionData(r)),
                  },
            );
            if (remove)
              await db
                .prepare("DELETE FROM publications WHERE id=? AND target=?")
                .run(id, target);
            else
              await db
                .prepare(
                  "INSERT INTO publications(id,target,digest) VALUES(?,?,?) ON CONFLICT(id,target) DO UPDATE SET digest=excluded.digest",
                )
                .run(id, target, hash);
            counts?.schedule();
            if (!remove) await queue.enqueue(editionData(r), hash);
            return send(200, {
              translation: await queue.status(id),
              sent: remove ? null : hash,
            });
          } catch {
            return send(502, null);
          } finally {
            transfers.delete(id);
          }
        }
        const current =
          (
            await db
              .prepare("SELECT max(rev) rev FROM revisions WHERE id=?")
              .get(id)
          ).rev ?? 0;
        if (current !== rev) return send(409, null);
        if (path !== "/api") {
          if (!current) return send(404, null);
          if (path === "/edition") {
            const saved = await db
              .prepare("SELECT data FROM revisions WHERE id=? AND rev=?")
              .get(id, rev);
            try {
              const selectedVersions = snapshot(
                JSON.parse(saved.data).versions,
                input.selected,
              );
              for (const lang of input.selected)
                validateBlocks(selectedVersions[lang]);
            } catch {
              return send(400, null);
            }
          }
          if (path === "/edition")
            await db
              .prepare(
                "INSERT INTO editions(id,rev,selection) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET rev=excluded.rev,selection=excluded.selection",
              )
              .run(id, rev, JSON.stringify(input.selected));
          else {
            if (
              await db.prepare("SELECT 1 FROM publications WHERE id=?").get(id)
            )
              return send(423, null);
            await db.prepare("DELETE FROM editions WHERE id=?").run(id);
          }
          return send(200, true);
        }
        if (
          !versions ||
          !["en", "de"].every(
            (k) =>
              typeof versions[k]?.title === "string" &&
              typeof versions[k]?.body === "string",
          )
        )
          return send(400, null);
        try {
          for (const lang of languages) {
            const v = versions[lang];
            publicMeta(v.meta);
            if (
              v.comments !== undefined &&
              (!Array.isArray(v.comments) ||
                !v.comments.every(
                  (c) =>
                    typeof c?.text === "string" &&
                    typeof c.quote === "string" &&
                    Number.isInteger(c.start),
                ))
            )
              return send(400, null);
          }
        } catch {
          return send(400, null);
        }
        await db
          .prepare("INSERT INTO revisions VALUES(?,?,?,?)")
          .run(id, rev + 1, JSON.stringify({ id, versions }), Date.now());
        send(200, rev + 1);
      });
    } catch (e) {
      if (e.code === "23505") return send(409, null);
      send(500, null);
    }
  });
  server.on("close", () => {
    counts?.close();
    queue.close();
    db.close();
  });
  return server;
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.umask(0o077);
  const dir =
    process.env.DATA_DIR ||
    resolve(homedir(), ".local/share/tendstead-stories");
  mkdirSync(dir, { recursive: true });
  if (
    process.env.STORIES_DB &&
    !["postgres", "sqlite"].includes(process.env.STORIES_DB)
  )
    throw Error("Invalid STORIES_DB");
  const editor = app(
    process.env.STORIES_DB === "postgres"
      ? await postgresDatabase(process.env)
      : resolve(dir, "library.sqlite"),
    destination(dir, process.env.STORIES_PUBLISH, process.env.STORIES_ORIGIN),
    {
      ...settings("editor"),
      views: process.env.VIEWS_FILE || resolve(dir, "counts.sqlite"),
    },
    process.env,
  );
  monitor(editor, process.env.TENDSTEAD_METRICS_ADDR);
  editor.listen(
    Number(process.env.PORT || 4179),
    process.env.CONTAINER ? "0.0.0.0" : "127.0.0.1",
  );
}
