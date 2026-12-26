import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { allowed, asset, settings, siteServer } from "./access.js";
import { digest } from "./publish.js";
import MarkdownIt from "markdown-it";
const decode = new MarkdownIt().utils.unescapeAll;
export function shelf(root, file, config = {}) {
  const db = new DatabaseSync(file);
  const counts = new DatabaseSync(config.views ?? ":memory:", {
    timeout: 1000,
  });
  counts.exec(
    "CREATE TABLE IF NOT EXISTS view_events(story TEXT, viewed_at INTEGER, count INTEGER, PRIMARY KEY(story, viewed_at)) WITHOUT ROWID",
  );
  const countView = counts.prepare(
    "INSERT INTO view_events VALUES(?,?,1) ON CONFLICT(story,viewed_at) DO UPDATE SET count=count+1",
  );
  db.exec(
    "CREATE TABLE IF NOT EXISTS votes(story TEXT,token TEXT,score INTEGER,PRIMARY KEY(story,token))",
  );
  const server = siteServer(config, async (req, res) => {
    if (!allowed(req, res, server, config)) return;
    const send = (code, data) =>
      res
        .writeHead(code, { "Content-Type": "application/json" })
        .end(JSON.stringify(data));
    const path = req.url;
    try {
      if (req.method === "GET" && asset(path, res, true)) return;
      if (req.method === "GET" && path === "/actions.js")
        return res
          .writeHead(200, { "Content-Type": "text/javascript" })
          .end(readFileSync(new URL("./actions.js", import.meta.url)));
      if (req.method === "GET" && path === "/catalog") {
        const rows = [];
        for (const id of readdirSync(root)) {
          if (!/^[a-f0-9-]{36}$/.test(id)) continue;
          try {
            const name = join(root, id, "index.html");
            const html = readFileSync(name, "utf8");
            const title = html.match(/<title>([^<]*)<\/title>/)?.[1];
            if (title)
              rows.push({
                id,
                title: decode(title),
                info:
                  html.match(
                    /<meta name="story-details" content="([^"]*)">/,
                  )?.[1] ?? "",
                langs: [
                  ...html.matchAll(/<article class="reading" id="(en|de)"/g),
                ]
                  .map((m) => m[1])
                  .sort(),
                date: statSync(name).mtimeMs,
                ...db
                  .prepare(
                    "SELECT count(*) FILTER(WHERE score=1) up,count(*) FILTER(WHERE score=-1) down FROM votes WHERE story=?",
                  )
                  .get(id),
              });
          } catch (e) {
            if (e.code !== "ENOENT") throw e;
          }
        }
        return send(
          200,
          rows.sort((a, b) => b.date - a.date),
        );
      }
      const match = path.match(/^\/([a-f0-9-]{36})\/(index\.html|vote)$/);
      if (!match) return send(404, null);
      const [, id, route] = match;
      const name = join(root, id, "index.html");
      if (req.method === "GET" && route === "index.html") {
        const html = readFileSync(name, "utf8");
        if (
          !req.headers["sec-purpose"]?.includes("prefetch") &&
          req.headers.purpose !== "prefetch"
        ) {
          try {
            countView.run(id, Math.floor(Date.now() / 60000) * 60000);
          } catch {
            console.warn("View counter unavailable");
          }
        }
        return res
          .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
          .end(
            html.replace(
              "<nav>",
              '<script src="/actions.js" defer></script><nav><a href="/">All stories</a>',
            ),
          );
      }
      if (req.method === "POST" && route === "vote") {
        statSync(name);
        let raw = "";
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 256) return send(413, null);
        }
        const { token, score } = JSON.parse(raw);
        if (
          typeof token !== "string" ||
          !/^[-a-f0-9]{36}$/.test(token) ||
          ![-1, 0, 1].includes(score)
        )
          return send(400, null);
        const key = digest(id + token);
        if (score === 0)
          db.prepare("DELETE FROM votes WHERE story=? AND token=?").run(
            id,
            key,
          );
        else
          db.prepare("INSERT OR REPLACE INTO votes VALUES(?,?,?)").run(
            id,
            key,
            score,
          );
        return send(200, true);
      }
      send(404, null);
    } catch (e) {
      send(
        e.code === "ENOENT" ? 404 : e instanceof SyntaxError ? 400 : 500,
        null,
      );
    }
  });
  server.on("close", () => {
    counts.close();
    db.close();
  });
  return server;
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.umask(0o077);
  shelf(
    process.env.PUBLIC_DIR || "./published",
    join(process.env.DATA_DIR || ".", "feedback.sqlite"),
    {
      ...settings("reader"),
      views:
        process.env.VIEWS_FILE ||
        join(process.env.DATA_DIR || ".", "counts.sqlite"),
    },
  ).listen(
    Number(process.env.PORT || 4180),
    process.env.CONTAINER ? "0.0.0.0" : "127.0.0.1",
  );
}
