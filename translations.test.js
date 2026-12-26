import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { app } from "./server.js";
import { destination } from "./publish.js";
import { shelf } from "./shelf.js";
import { chunks } from "./translations.js";
async function start(t, service) {
  await new Promise((resolve) => service.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    if (service.listening) service.close();
  });
  return "http://127.0.0.1:" + service.address().port;
}
test("offline publication, durable retry, consent, cache, manual translations and private view timestamps", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "translate-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, "library.sqlite"),
    views = join(dir, "views.sqlite");
  let offline = true;
  const requests = [];
  const model = await start(
    t,
    createServer(async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      const { selection } = JSON.parse(JSON.parse(body).messages[1].content);
      requests.push(selection);
      if (offline) return res.writeHead(503).end();
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: selection === "Garten" ? "Garden" : "**Flowers**",
              },
            },
          ],
        }),
      );
    }),
  );
  const publisher = destination(dir, "local");
  const create = () =>
    app(
      file,
      publisher,
      { views },
      { AI_PROVIDER: "llama", AI_URL: model, AI_MODEL: "test" },
    );
  let server = create(),
    editor = await start(t, server);
  const reader = await start(
    t,
    shelf(join(dir, "rehearsal"), ":memory:", { views }),
  );
  const id = crypto.randomUUID();
  const post = async (path, data) => {
    const r = await fetch(editor + path, {
      method: "POST",
      headers: { Origin: editor, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    assert.equal(r.status, 200, path);
    return r.json();
  };
  const current = async () =>
    (await (await fetch(editor + "/editions")).json())[0];
  const stats = async () => (await fetch(editor + "/stats/" + id)).json();
  const wait = async (predicate) => {
    for (let i = 0; i < 150; i++) {
      const job = (await stats()).translation;
      if (predicate(job)) return job;
      await delay(20);
    }
    assert.fail("translation queue did not reach expected state");
  };
  const versions = {
    de: {
      title: "Garten",
      body: "**Blumen**",
      comments: [{ start: 0, text: "SECRET", quote: "Blumen" }],
      meta: { spice: 2 },
    },
    en: { title: "PRIVATE", body: "hidden" },
  };
  await post("/api", { id, rev: 0, versions });
  await post("/edition", { id, rev: 1, selected: ["de"] });
  const now = Date.now();
  await post("/publish", await current());
  const pending = await wait((j) => j?.due > now + 890000);
  assert.ok(pending.due <= Date.now() + 900000);
  const link = reader + "/" + id + "/index.html";
  const original = await (await fetch(link)).text();
  assert.match(original, /Blumen/);
  assert.doesNotMatch(original, /PRIVATE|SECRET|translation">EN/);
  await new Promise((resolve) => server.close(resolve));
  const db = new DatabaseSync(file);
  db.prepare("UPDATE translations SET due=?").run(Date.now() + 150);
  db.close();
  offline = false;
  server = create();
  editor = await start(t, server);
  await wait((j) => j?.state === "ready");
  assert.deepEqual(requests, ["Garten", "Garten", "**Blumen**"]);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
  });
  t.after(() => browser.close());
  const p = await browser.newPage();
  p.setDefaultTimeout(3500);
  await p.goto(reader);
  await p.locator(".ts-sidebar .ts-brand").waitFor();
  await p.setViewportSize({ width: 390, height: 820 });
  const mobileBar = p.locator(".ts-mobile-bar");
  await mobileBar
    .getByRole("link", { name: "Stories" })
    .locator("svg")
    .waitFor();
  assert.equal(await mobileBar.locator(".ts-menu-trigger").isVisible(), false);
  assert.equal(
    await mobileBar
      .locator(".ts-nav-label")
      .evaluate((el) => getComputedStyle(el).clipPath),
    "inset(50%)",
  );
  await p.setViewportSize({ width: 1280, height: 820 });
  await p.goto(link);
  assert.equal(await p.locator("article:visible").getAttribute("lang"), "de");
  await p.getByText("EN · AI").click();
  await p.getByText("Keep original").click();
  await p.getByText("EN · AI").click();
  await p.getByText("Read translation").click();
  await p
    .locator("article:visible .tag")
    .filter({ hasText: "AI translation" })
    .waitFor();
  assert.equal(await p.locator("article:visible h1").innerText(), "Garden");
  assert.equal(
    await p.locator("article:visible strong").innerText(),
    "Flowers",
  );
  assert.equal((await fetch(reader + "/stats/" + id)).status, 404);
  assert.doesNotMatch(
    await (await fetch(reader + "/catalog")).text(),
    /views|hour|SECRET/,
  );
  const counts = (await stats()).views;
  assert.equal(
    counts.reduce((n, r) => n + r.count, 0),
    2,
  );
  assert.ok(counts.every((row) => row.viewedAt % 60000 === 0));
  assert.deepEqual(Object.keys(counts[0]), ["viewedAt", "count"]);
  await p.goto(editor);
  await p
    .getByText("Editions", { exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await p.getByText("Garten", { exact: true }).first().click();
  await p.getByText("2 views · Editor only").click();
  for (const width of [1280, 390]) {
    await p.setViewportSize({ width, height: 820 });
    await p
      .getByText(
        new Date(counts[0].viewedAt).toLocaleString(undefined, {
          dateStyle: "medium",
          timeStyle: "short",
        }),
        { exact: true },
      )
      .first()
      .waitFor();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await p.setViewportSize({ width: 1280, height: 820 });
  await p.getByText(/AI EN · Ready/).waitFor();
  await post("/publish", await current());
  await wait((j) => j?.state === "ready");
  assert.equal(requests.length, 3);
  versions.de.body = "Neue Blumen";
  await post("/api", { id, rev: 1, versions });
  await post("/edition", { id, rev: 2, selected: ["de"] });
  offline = true;
  await post("/publish", await current());
  await wait((j) => j?.due > Date.now() + 800000);
  offline = false;
  await post("/retry", await current());
  await wait((j) => j?.state === "ready");
  assert.deepEqual(requests.slice(3), ["Neue Blumen", "Neue Blumen"]);
  await post("/edition", { id, rev: 2, selected: ["de", "en"] });
  await post("/publish", await current());
  assert.equal((await stats()).translation, null);
  assert.match(await (await fetch(link)).text(), /PRIVATE/);
  assert.equal(requests.length, 5);
  await post("/unpublish", await current());
  assert.equal((await fetch(link)).status, 404);
});
test("long source splits without discarding separators", () => {
  const text = ("Wind over water. ".repeat(128) + "\n\n").repeat(4);
  assert.equal(chunks(text).join(""), text);
  assert.ok(chunks(text).every((part) => part.length <= 1800));
});

import { translate } from "./translations.js";
import { render } from "./reader.js";
import { validateBlocks } from "./editions.js";
test("optional passages preserve boundaries, escaping and filters through translation", async () => {
  const de = {
    title: "Demo",
    body: "Start\n:::kink Seide\n**A**\n\nB\n:::\nEnde",
  };
  const en = await translate(
    { versions: { de } },
    "en",
    async ({ selection }) => {
      assert.doesNotMatch(selection, /:::/);
      return selection === "Seide" ? "Silk <img>" : selection;
    },
  );
  const html = render({ versions: { en, de: { title: "", body: "" } } });
  assert.match(html, /<details class="optional"><summary>💎 Silk &lt;img&gt;/);
  assert.match(html, /<strong>A<\/strong>[\s\S]*B[\s\S]*<\/details>\s*<p>Ende/);
  assert.equal(
    JSON.parse(
      decodeURIComponent(html.match(/story-details" content="([^"]+)/)[1]),
    ).kinks,
    "Silk <img>",
  );
  assert.throws(() => validateBlocks({ body: ":::kink Silk\nA" }));
  assert.throws(() =>
    validateBlocks({ body: ":::kink Silk\n:::kink Other\nA\n:::\n:::" }),
  );
});
