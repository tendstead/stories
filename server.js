import { allowed, settings, asset, siteServer } from "./access.js";
import { translations } from "./translations.js";
import { suggest } from "./ai.js";
import { publicMeta, snapshot, languages, complete } from "./editions.js";
import { render } from "./reader.js";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { digest, destination } from "./publish.js";
export function app(file, publisher = null, config = {}, ai = {}) {
  let generating = false;
  const transfers = new Set();
  const target = publisher?.target;
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE IF NOT EXISTS publications(id TEXT,target TEXT,digest TEXT,PRIMARY KEY(id,target));
 CREATE TABLE IF NOT EXISTS revisions(
    id TEXT, rev INTEGER, data TEXT, saved INTEGER, PRIMARY KEY(id,rev));
    CREATE TABLE IF NOT EXISTS editions(id TEXT PRIMARY KEY, rev INTEGER);`);
  // Legacy editions used all complete translations. Preserve that selection.
  if (
    !db
      .prepare("PRAGMA table_info(editions)")
      .all()
      .some((c) => c.name === "selection")
  )
    db.exec("ALTER TABLE editions ADD COLUMN selection TEXT");
  const queue = translations(db, publisher, ai, transfers);
  function editionData(r) {
    const { id, versions } = JSON.parse(r.data);
    const selected =
      r.selection === null
        ? languages.filter((l) => complete(versions, l))
        : JSON.parse(r.selection);
    return { id, versions: snapshot(versions, selected) };
  }
  function publication(r) {
    const hash = digest(render(editionData(r)));
    const sent = db
      .prepare("SELECT digest FROM publications WHERE id=? AND target=?")
      .get(r.id, target ?? "")?.digest;
    return {
      translation: queue.status(r.id),
      autoTranslate: queue.enabled,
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
        const stats = path.match(/^\/stats\/([a-f0-9-]{36})$/);
        if (stats) {
          const id = stats[1];
          let views = null;
          if (config.views) {
            let counts;
            try {
              counts = new DatabaseSync(config.views, {
                readOnly: true,
                timeout: 1000,
              });
              views = counts
                .prepare(
                  "SELECT hour,count FROM views WHERE story=? ORDER BY hour DESC",
                )
                .all(id);
            } catch {
              views = null;
            } finally {
              counts?.close();
            }
          }
          return send(200, { views, translation: queue.status(id) });
        }
        if (path === "/editions")
          return send(
            200,
            db
              .prepare(
                "SELECT r.*,e.rev edition,e.selection FROM revisions r JOIN editions e USING(id,rev) ORDER BY saved DESC",
              )
              .all()
              .map((r) => ({
                ...editionData(r),
                ...publication(r),
                saved: r.saved,
                rev: r.rev,
                edition: r.edition,
              })),
          );
        if (path === "/api")
          return send(
            200,
            db
              .prepare(
                `SELECT r.*, e.rev edition FROM revisions r
          LEFT JOIN editions e USING(id) WHERE r.rev=(SELECT max(rev) FROM revisions WHERE id=r.id)
          ORDER BY saved DESC`,
              )
              .all()
              .map(row),
          );
        const edition = path.match(/^\/edition\/([a-f0-9-]{36})$/);
        if (edition) {
          const record = db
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
            db
              .prepare("SELECT * FROM revisions WHERE id=? ORDER BY rev DESC")
              .all(match[1])
              .map(row),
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
          "/retry",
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
      if (path === "/suggest") {
        if (
          ![input?.selection, input?.prompt].every(
            (x) => typeof x === "string" && x.trim() && x.length <= 16000,
          )
        )
          return send(400, null);
        if (!ai.AI_PROVIDER) return send(503, null);
        if (generating) return send(429, null);
        generating = true;
        try {
          return send(200, await suggest(input, ai));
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
      if (transfers.has(id)) return send(423, null);
      if (path === "/retry")
        return queue.retry(id, input.hash) ? send(200, true) : send(409, null);
      if (path === "/publish" || path === "/unpublish") {
        if (!publisher) return send(503, null);
        const r = db
          .prepare(
            "SELECT r.*,e.selection FROM revisions r JOIN editions e USING(id,rev) WHERE r.id=?",
          )
          .get(id);
        if (!r) return send(409, null);
        const { hash, sent } = publication(r);
        if (
          r.rev !== rev ||
          input.hash !== hash ||
          input.target !== target ||
          input.sent !== sent
        )
          return send(409, null);
        const remove = path === "/unpublish";
        if (remove && !sent) return send(409, null);
        transfers.add(id);
        try {
          queue.cancel(id);
          // A lost acknowledgement can leave a live page. Preserve the withdrawal path.
          db.prepare("INSERT OR REPLACE INTO publications VALUES(?,?,?)").run(
            id,
            target,
            "unconfirmed",
          );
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
            db.prepare("DELETE FROM publications WHERE id=? AND target=?").run(
              id,
              target,
            );
          else
            db.prepare("INSERT OR REPLACE INTO publications VALUES(?,?,?)").run(
              id,
              target,
              hash,
            );
          if (!remove) queue.enqueue(editionData(r), hash);
          return send(200, {
            translation: queue.status(id),
            sent: remove ? null : hash,
          });
        } catch {
          return send(502, null);
        } finally {
          transfers.delete(id);
        }
      }
      const current =
        db.prepare("SELECT max(rev) rev FROM revisions WHERE id=?").get(id)
          .rev ?? 0;
      if (current !== rev) return send(409, null);
      if (path !== "/api") {
        if (!current) return send(404, null);
        if (path === "/edition") {
          const saved = db
            .prepare("SELECT data FROM revisions WHERE id=? AND rev=?")
            .get(id, rev);
          try {
            snapshot(JSON.parse(saved.data).versions, input.selected);
          } catch {
            return send(400, null);
          }
        }
        if (path === "/edition")
          db.prepare(
            "INSERT OR REPLACE INTO editions(id,rev,selection) VALUES(?,?,?)",
          ).run(id, rev, JSON.stringify(input.selected));
        else {
          if (db.prepare("SELECT 1 FROM publications WHERE id=?").get(id))
            return send(423, null);
          db.prepare("DELETE FROM editions WHERE id=?").run(id);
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
      db.prepare("INSERT INTO revisions VALUES(?,?,?,?)").run(
        id,
        rev + 1,
        JSON.stringify({ id, versions }),
        Date.now(),
      );
      send(200, rev + 1);
    } catch {
      send(500, null);
    }
  });
  server.on("close", () => {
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
  app(
    resolve(dir, "library.sqlite"),
    destination(dir, process.env.STORIES_PUBLISH, process.env.STORIES_ORIGIN),
    {
      ...settings("editor"),
      views: process.env.VIEWS_FILE || resolve(dir, "counts.sqlite"),
    },
    process.env,
  ).listen(
    Number(process.env.PORT || 4179),
    process.env.CONTAINER ? "0.0.0.0" : "127.0.0.1",
  );
}
