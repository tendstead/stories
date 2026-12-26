import { destination } from "./publish.js";
import { existsSync, readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { app } from "./server.js";

test("drafts, translations, version conflicts and isolated snapshots", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "stories-publish-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const server = app(":memory:", destination(dir, "local"));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  assert.equal(
    (await fetch(url + "/api", { headers: { Origin: "https://example.org" } }))
      .status,
    403,
  );
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
  });
  t.after(() => browser.close());
  const p = await browser.newPage();
  p.setDefaultTimeout(3000);
  p.on("pageerror", console.error);
  const click = (name) =>
    p
      .getByText(name, { exact: true })
      .filter({ visible: true })
      .first()
      .click();
  await p.goto(url);
  await click("New story");
  assert.equal(await p.locator("textarea").getAttribute("lang"), "de");
  await click("EN");
  const composer = p.getByLabel("Story", { exact: true });
  for (const [keys, expected] of [
    ["Control+b", "**Text**"],
    ["Control+i", "*Text*"],
    ["Control+u", "++Text++"],
    ["Control+Shift+k", "## Text"],
    ["Control+Shift+h", "==Text=="],
    ["Control+Shift+e", "::Text::"],
    ["Meta+b", "**Text**"],
  ]) {
    await composer.fill("Text");
    await composer.selectText();
    await composer.press(keys);
    assert.equal(await composer.inputValue(), expected);
    await composer.press(keys);
    assert.equal(await composer.inputValue(), "Text");
  }
  await composer.fill("this **is** bold");
  await composer.selectText();
  await click("Bold");
  assert.equal(await composer.inputValue(), "**this is bold**");
  await click("Bold");
  assert.equal(await composer.inputValue(), "this is bold");
  await composer.fill("Before\nFirst **line**\n\nSecond line\nAfter");
  await composer.evaluate((el) =>
    el.setSelectionRange(7, el.value.indexOf("\nAfter")),
  );
  await click("Kink block");
  await p.getByLabel("Kink label").fill("Silk");
  await click("Mark passage");
  await click("Kink block");
  assert.equal(
    await composer.inputValue(),
    "Before\nFirst **line**\n\nSecond line\nAfter",
  );
  await click("Kink block");
  await p.getByLabel("Kink label").fill("Silk");
  await click("Mark passage");
  await click("Preview");
  const block = p.locator("details.optional");
  await block.locator("summary").waitFor();
  assert.equal(await block.locator("strong").isVisible(), false);
  assert.match(await p.locator("article").innerText(), /After/);
  await block.locator("summary").click();
  assert.equal(await block.locator("strong").innerText(), "line");
  await click("Back");
  await composer.fill("");
  await composer.press("Control+b");
  await p.keyboard.type("Word");
  assert.equal(await composer.inputValue(), "**Word**");
  await p.getByLabel("Title", { exact: true }).press("Control+i");
  assert.equal(await composer.inputValue(), "**Word**");
  await click("Chapter");
  await p.getByLabel("Story", { exact: true }).fill("## First\nText");
  await p.locator("textarea").evaluate((el) => el.setSelectionRange(9, 13));
  await click("Bold");
  await click("Preview");
  await p.locator("article strong").waitFor();
  assert.equal(await p.locator("article h2").innerText(), "First");
  await click("Back");
  await p.getByLabel("Title", { exact: true }).fill("Orchard");
  await p.getByLabel("Story", { exact: true }).fill("Original <img src=x>");
  await click("DE");
  await p.getByLabel("Title", { exact: true }).fill("Garten");
  await p.getByLabel("Story", { exact: true }).fill("Ein Baum");
  await click("Save edition");
  assert.equal(
    await p.getByRole("checkbox", { name: /English/ }).isChecked(),
    false,
  );
  await p.getByRole("checkbox", { name: /English/ }).check();
  await click("Confirm edition");
  await p.getByText("Edition saved locally").waitFor();
  const [old] = await (await fetch(url + "/api")).json();
  assert.equal(old.versions.de.body, "Ein Baum");
  await click("EN");
  await p.getByLabel("Story", { exact: true }).fill("Unpublished");
  await click("History");
  await p.locator("summary").filter({ hasText: "Revision " }).first().waitFor();
  assert.ok((await p.locator("summary").count()) >= 2);
  assert.equal(
    (
      await fetch(url + "/api", {
        method: "POST",
        headers: { Origin: url, "Content-Type": "application/json" },
        body: JSON.stringify(old),
      })
    ).status,
    409,
  );
  await p.setViewportSize({ width: 375, height: 720 });
  await click("DE");
  await p
    .locator(".ts-mobile-bar")
    .getByRole("link", { name: "Editions" })
    .click();
  await p.getByText("No test copy", { exact: true }).waitFor();
  await click("Garten");
  await click("EN");
  await p.locator("article").waitFor();
  assert.match(await p.locator("article").innerText(), /Original <img src=x>/);
  assert.equal(await p.locator("article img").count(), 0);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  const exported = await (await fetch(url + "/edition/" + old.id)).text();
  assert.match(exported, /Original &lt;img/);
  assert.match(exported, /Ein Baum/);
  assert.ok(!exported.includes("Unpublished"));
  const saved = join(dir, "rehearsal", old.id, "index.html");
  await click("Test publish");
  await click("Cancel");
  assert.ok(!existsSync(saved));
  await click("Test publish");
  await click("Confirm transfer");
  await p.getByText("Local test verified", { exact: true }).waitFor();
  await p.getByText("Test copy only", { exact: true }).waitFor();
  assert.equal(readFileSync(saved, "utf8"), exported);
  const post = async (path, data) =>
    fetch(url + path, {
      method: "POST",
      headers: { Origin: url, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  const [edition] = await (await fetch(url + "/editions")).json();
  assert.equal(
    (await post("/publish", { ...edition, hash: "stale" })).status,
    409,
  );
  const [draft] = await (await fetch(url + "/api")).json();
  assert.equal((await post("/withdraw", draft)).status, 423);
  await click("Remove test copy");
  await click("Confirm withdrawal");
  await p.getByText("Test copy removed", { exact: true }).waitFor();
  assert.ok(!existsSync(saved));
  await p
    .locator(".ts-mobile-bar")
    .getByRole("link", { name: "Library" })
    .click();
  await click("Orchard");
  await click("EN");
  assert.equal(
    await p.getByLabel("Story", { exact: true }).inputValue(),
    "Unpublished",
  );
  await click("Remove edition");
  await p.getByText("Edition removed").waitFor();
  assert.equal((await fetch(url + "/edition/" + old.id)).status, 404);
  await click("History");
  await p
    .locator("summary")
    .filter({ hasText: "Revision " + old.rev + " ·" })
    .click();
  await click("Restore both languages as new revision");
  await p.getByText("Saved", { exact: true }).waitFor();
  await p.reload();
  await click("Garten");
  await click("EN");
  assert.equal(
    await p.getByLabel("Story", { exact: true }).inputValue(),
    "Original <img src=x>",
  );
});

import { render } from "./reader.js";
test("standalone reader escapes markup and omits incomplete translations", () => {
  const html = render({
    versions: {
      en: { title: "</title>", body: "<script>bad()</script>" },
      de: { title: "", body: "unfinished" },
    },
  });
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes("unfinished"));
  assert.match(html, /&lt;script&gt;/);
});

test("excluded translations never leave the edition endpoints", async (t) => {
  const server = app(":memory:");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  const post = (path, data) =>
    fetch(url + path, {
      method: "POST",
      headers: { Origin: url, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  const id = crypto.randomUUID();
  const versions = {
    en: {
      title: "Public",
      body: "## Chapter one\n**Hello** *again* <script>bad()</script>",
    },
    de: { title: "SECRET", body: "UNFINISHED" },
  };
  assert.equal((await post("/api", { id, rev: 0, versions })).status, 200);
  for (const selected of [undefined, [], ["fr"], ["en", "en"]]) {
    assert.equal(
      (await post("/edition", { id, rev: 1, selected })).status,
      400,
    );
  }
  assert.equal(
    (await post("/edition", { id, rev: 1, selected: ["en"] })).status,
    200,
  );
  for (const path of ["/editions", "/edition/" + id]) {
    const text = await (await fetch(url + path)).text();
    assert.doesNotMatch(text, /SECRET|UNFINISHED/);
    assert.match(text, /Public/);
    if (path != "/editions") {
      assert.match(text, /<h2>Chapter one<\/h2>/);
      assert.match(text, /<strong>Hello<\/strong> <em>again<\/em>/);
      assert.doesNotMatch(text, /<script>|href="#de"/);
    }
  }
  assert.match(await (await fetch(url + "/api")).text(), /UNFINISHED/);
});

test("pre-selection editions preserve their saved translations on upgrade", async (t) => {
  const { DatabaseSync } = await import("node:sqlite");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "stories-migration-"));
  const file = join(dir, "test.db");
  const id = crypto.randomUUID();
  const db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE revisions(id TEXT,rev INTEGER,data TEXT,saved INTEGER,PRIMARY KEY(id,rev)); CREATE TABLE editions(id TEXT PRIMARY KEY,rev INTEGER)",
  );
  const versions = {
    en: { title: "One", body: "First text" },
    de: { title: "Eins", body: "Erster Text" },
  };
  db.prepare("INSERT INTO revisions VALUES(?,1,?,0)").run(
    id,
    JSON.stringify({ id, versions }),
  );
  db.prepare("INSERT INTO editions VALUES(?,1)").run(id);
  db.close();
  const server = app(file);
  t.after(async () => {
    await new Promise((r) => server.close(r));
    rmSync(dir, { recursive: true });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const result = await fetch(
    "http://127.0.0.1:" + server.address().port + "/editions",
  );
  assert.deepEqual((await result.json())[0].versions, versions);
});

test("an interrupted publication can be withdrawn after losing its acknowledgement", async (t) => {
  const id = crypto.randomUUID();
  const publisher = {
    target: "local",
    async transfer(payload) {
      if (payload.operation === "publish") throw Error("offline");
      assert.deepEqual(payload, { operation: "withdraw", id });
    },
  };
  const server = app(":memory:", publisher);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  const post = (path, input) =>
    fetch(url + path, {
      method: "POST",
      headers: { Origin: url, "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  const current = async () =>
    (await (await fetch(url + "/editions")).json())[0];
  const versions = {
    en: { title: "Example", body: "Sample" },
    de: { title: "", body: "" },
  };
  assert.ok((await post("/api", { id, rev: 0, versions })).ok);
  assert.ok((await post("/edition", { id, rev: 1, selected: ["en"] })).ok);
  assert.equal((await post("/publish", await current())).status, 502);
  assert.equal((await current()).sent, "unconfirmed");
  assert.equal((await post("/withdraw", { id, rev: 1 })).status, 423);
  assert.ok((await post("/unpublish", await current())).ok);
  assert.equal((await current()).sent, null);
});

import { shelf } from "./shelf.js";
import { createServer } from "node:http";
import { settings } from "./access.js";
async function listen(t, server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  return "http://127.0.0.1:" + server.address().port;
}
test("private annotations, explicit selection and a separate published shelf", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "shelf-"));
  t.after(() => rmSync(dir, { recursive: true }));
  let received;
  const model = await listen(
    t,
    createServer(async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      received = { path: req.url, ...JSON.parse(body) };
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: received.messages[0].content.includes(
                  "Suggest metadata",
                )
                  ? JSON.stringify({
                      title: "Licht",
                      kinks: ["Silk"],
                      warnings: ["Darkness"],
                      tags: ["Night", "Stars", "stars", "NIGHT"],
                      spice: 5,
                      author: "ignored",
                    })
                  : "lantern",
              },
            },
          ],
        }),
      );
    }),
  );
  const url = await listen(
    t,
    app(
      ":memory:",
      destination(dir, "local"),
      {},
      { AI_PROVIDER: "llama", AI_MODEL: "test", AI_URL: model },
    ),
  );
  const reader = await listen(t, shelf(join(dir, "rehearsal"), ":memory:"));
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
  });
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 390, height: 820 } });
  p.setDefaultTimeout(4500);
  p.on("pageerror", console.error);
  const click = (name) =>
    p
      .getByText(name, { exact: true })
      .filter({ visible: true })
      .first()
      .click();
  await p.goto(url);
  const bar = p.locator(".ts-mobile-bar");
  assert.equal(await bar.getByRole("button", { name: "Menu" }).count(), 0);
  for (const name of ["Library", "Editions"]) {
    await bar.getByRole("link", { name }).locator("svg").waitFor();
  }
  await bar.getByRole("button", { name: "New story" }).click();
  await p.getByLabel("Title", { exact: true }).fill("Night & day");
  await p.locator(".metadata summary").click();
  await p.getByLabel(/Spice/).selectOption({ label: "3 / 5" });
  await p.getByLabel("Genre").fill("Mystery");
  const body = p.getByLabel("Story", { exact: true });
  await body.fill("A lamp. ++Code++ ==Gold== ::Ember::");
  const select = () => body.evaluate((el) => el.setSelectionRange(2, 6));
  await select();
  await click("Comment");
  await p.getByLabel("New comment").fill("SECRET");
  await click("Add comment");
  await select();
  await click("Local AI");
  await p.getByLabel("Instruction").fill("Revise");
  assert.equal(received, undefined);
  await click("Send selection");
  await p.getByLabel("Suggestion").waitFor();
  assert.equal(received.path, "/v1/chat/completions");
  assert.deepEqual(JSON.parse(received.messages[1].content), {
    selection: "lamp",
    prompt: "Revise",
  });
  assert.match(await body.inputValue(), /lamp/);
  await click("Replace selection");
  await p.getByLabel("Tags", { exact: true }).fill("Night");
  await p.getByLabel("Tags", { exact: true }).press("Enter");
  await click("Suggest title and details");
  await click("Fill empty fields");
  assert.deepEqual(JSON.parse(received.messages[1].content), {
    story: await body.inputValue(),
    vocabulary: { genre: ["Mystery"], tags: ["Night"] },
  });
  assert.match(received.messages[0].content, /German/);
  await click("Replace Tags");
  await p.getByRole("button", { name: "Remove Stars" }).click();
  await p.getByLabel("Tags", { exact: true }).fill("Rain");
  await p.getByLabel("Tags", { exact: true }).press("Enter");
  await click("Dismiss");
  await click("Save edition");
  await click("Confirm edition");
  await click("Edition saved locally");
  const [edition] = await (await fetch(url + "/editions")).json();
  assert.doesNotMatch(JSON.stringify(edition), /SECRET|Revise/);
  assert.match(await (await fetch(url + "/api")).text(), /SECRET/);
  assert.ok(
    (
      await fetch(url + "/publish", {
        method: "POST",
        headers: { Origin: url, "Content-Type": "application/json" },
        body: JSON.stringify(edition),
      })
    ).ok,
  );
  assert.equal((await fetch(reader + "/api")).status, 404);
  await p.goto(reader);
  await click("Exclude kink");
  await p.getByRole("button", { name: "Silk", exact: true }).click();
  await p.getByText("No matches").waitFor();
  await click("Clear filters");
  await click("Genre");
  await p.getByRole("button", { name: "Mystery", exact: true }).click();
  await click("Tags");
  await p.getByRole("button", { name: "Rain", exact: true }).click();
  await p.getByLabel("Spice").selectOption("3");
  await p.getByText("No matches").waitFor();
  await p.getByLabel("Spice").selectOption("2");
  await click("Night & day");
  await p.getByText("Darkness", { exact: true }).waitFor();
  await p.locator("article mark").waitFor();
  assert.equal(await p.locator("article u").innerText(), "Code");
  assert.equal(await p.locator(".heat").innerText(), "Ember");
  assert.match(await p.locator("article:visible").innerText(), /lantern/);
  assert.equal(
    await p.locator("article:visible .ratings small").innerText(),
    "🔥🔥",
  );
  assert.doesNotMatch(await p.content(), /SECRET|Revise/);
  assert.equal(await p.getByRole("button", { name: "Bookmark" }).count(), 0);
  const storyUrl = p.url();
  await click("↑ Upvote");
  await p.getByText("Vote saved").waitFor();
  const result = async () =>
    (await (await fetch(reader + "/catalog")).json())[0];
  assert.equal((await result()).up, 1);
  await Promise.all([
    p.waitForResponse((r) => r.url().endsWith("/vote")),
    click("↓ Downvote"),
  ]);
  assert.equal((await result()).down, 1);
  assert.equal((await result()).up, 0);
  await click("All stories");

  await p.getByText("Night & day").waitFor();
  assert.equal(await p.getByText("Bookmarks").count(), 0);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.goto(storyUrl);
  await p.locator("article mark").waitFor();
  assert.equal(
    await p
      .getByRole("button", { name: "↓ Downvote" })
      .getAttribute("aria-pressed"),
    "true",
  );
});
test("container startup requires authentication and locks all routes", async (t) => {
  assert.throws(() => settings("reader", { CONTAINER: "1" }));
  const config = {
    credential: "Basic " + Buffer.from(crypto.randomUUID()).toString("base64"),
  };
  for (const service of [
    app(":memory:", null, config),
    shelf(".", ":memory:", config),
  ]) {
    const url = await listen(t, service);
    for (const route of ["/", "/catalog", "/api", "/actions.js"])
      assert.equal((await fetch(url + route)).status, 401);
    assert.equal(
      (await fetch(url, { headers: { Authorization: config.credential } }))
        .status,
      200,
    );
  }
});

test("Pi editor rotates shared access explicitly and displays only aggregate feedback", async (t) => {
  const id = crypto.randomUUID();
  const operations = [];
  const secret = "Äpfel über sieben Brücken 🌙";
  const service = app(":memory:", {
    pi: true,
    target: "https://reader.example.org",
    async transfer(payload) {
      operations.push(payload.operation);
      if (payload.operation === "password") {
        assert.equal(payload.password, secret);
        return;
      }
      if (payload.operation === "publish") return;
      assert.deepEqual(payload, { operation: "feedback_batch", ids: [id] });
      return {
        [id]: {
          up: 3,
          down: 1,
          views: [{ hour: 3600000, count: 8 }],
          extra: "private",
        },
      };
    },
  });
  const url = await listen(t, service);
  const post = (route, data, origin = url) =>
    fetch(url + route, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  assert.equal(
    (
      await post(
        "/reader-password",
        { password: secret },
        "https://example.org",
      )
    ).status,
    403,
  );
  assert.equal(
    (await post("/reader-password", { password: "short" })).status,
    400,
  );
  assert.equal((await fetch(url + "/feedback/" + id)).status, 404);
  assert.equal(operations.length, 0);
  const versions = {
    en: { title: "Mock story", body: "Words" },
    de: { title: "", body: "" },
  };
  assert.ok((await post("/api", { id, versions, rev: 0 })).ok);
  assert.ok((await post("/edition", { id, rev: 1, selected: ["en"] })).ok);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
  });
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 720 } });
  p.setDefaultTimeout(4000);
  await p.goto(url);
  await p.getByText("Reader password", { exact: true }).click();
  await p.getByText("Generate passphrase").click();
  const field = p.getByLabel("New reader password");
  const phrase = await field.inputValue();
  assert.equal(phrase.split(" ").length, 7);
  assert.equal(
    await p.getByLabel("Confirm reader password").inputValue(),
    phrase,
  );
  assert.equal(await field.getAttribute("type"), "text");
  await p.getByText("Hide password").click();
  assert.equal(await field.getAttribute("type"), "password");
  await field.fill(secret);
  await p.getByLabel("Confirm reader password").fill("mismatch");
  const submit = p.getByText("Update reader password", { exact: true });
  assert.ok(await submit.isDisabled());
  await p.getByLabel("Confirm reader password").fill(secret);
  await submit.click();
  await p.getByText("Gutenberg reader password updated.").waitFor();
  assert.deepEqual(operations, ["password"]);
  assert.equal(await (await fetch(url + "/feedback/" + id)).json(), null);
  const [edition] = await (await fetch(url + "/editions")).json();
  assert.ok((await post("/publish", edition)).ok);
  await p
    .getByText("Editions", { exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await p.getByText("Published", { exact: true }).waitFor();
  await p.getByText("Mock story", { exact: true }).first().click();
  await p.getByText(/3 upvotes/).waitFor();
  await p.getByText(/8 views/).waitFor();
  await p.getByText(/Updates every 5 minutes/).waitFor();
  await p.getByText(/8 views/).click();
  assert.deepEqual(operations, ["password", "publish", "feedback_batch"]);
  assert.ok(!(await (await fetch(url + "/api")).text()).includes(secret));
  assert.ok(
    !(await (await fetch(url + "/feedback/" + id)).text()).includes("private"),
  );
});

import { validPhrase, generatePhrase } from "./passphrase.js";
test("passphrase limits count Unicode code points", () => {
  for (const value of [
    "a".repeat(12),
    "ä".repeat(128),
    "🌙".repeat(127) + "A",
    generatePhrase(),
  ])
    assert.ok(validPhrase(value));
  for (const value of [
    " ".repeat(20),
    "🌙".repeat(11),
    "a".repeat(129),
    "x".repeat(12) + "\n",
    "🌙".repeat(128),
    null,
  ])
    assert.ok(!validPhrase(value));
});

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
test("Pi index safely filters published metadata and preserves legacy links", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "pi-catalog-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const html of [
    "<title>Legacy</title>",
    render({
      versions: {
        de: {
          title: "Wald",
          body: "Baum",
          meta: {
            kinks: "Silk",
            tags: "Rain, Night",
            kink: 4,
            warnings: "<img src=x>, Storms",
            private: "SECRET",
          },
        },
        en: { title: "Forest", body: "Tree" },
      },
    }),
  ]) {
    const dir = join(root, crypto.randomUUID());
    mkdirSync(dir);
    writeFileSync(join(dir, "index.html"), html);
  }
  execFileSync("python3", [
    "-I",
    "-c",
    'import runpy,sys,pathlib;runpy.run_path("deploy/receive.py")["catalog"](pathlib.Path(sys.argv[1]))',
    root,
  ]);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route("https://example.org/**", (route) =>
    route.fulfill(
      route.request().url().endsWith("actions.js")
        ? { path: "actions.js", contentType: "application/javascript" }
        : { path: join(root, "index.html"), contentType: "text/html" },
    ),
  );
  await page.goto("https://example.org/");
  assert.equal(await page.locator("img").count(), 0);
  assert.doesNotMatch(await page.content(), /SECRET/);
  assert.equal(await page.locator("a:visible").count(), 2);
  const warning = page.getByRole("button", {
    name: "Content warnings for Wald",
  });
  assert.equal(
    await page.getByRole("button", { name: /Content warnings/ }).count(),
    1,
  );
  const tag = page.getByText("<img src=x>", { exact: true });
  assert.equal(await tag.isVisible(), false);
  await warning.hover();
  await tag.waitFor();
  await warning.click();
  await page.mouse.move(0, 0);
  assert.ok(await page.getByText("Storms", { exact: true }).isVisible());
  await page.keyboard.press("Escape");
  assert.equal(await tag.isVisible(), false);
  await page.setViewportSize({ width: 375, height: 720 });
  await warning.click();
  await tag.waitFor();
  await warning.click();
  assert.equal(await tag.isVisible(), false);
  assert.equal(await page.locator("img").count(), 0);
  await page.getByText("Tags", { exact: true }).click();
  for (const name of ["Night", "Rain"]) {
    await page.getByRole("button", { name, exact: true }).click();
  }
  assert.equal(await page.locator("a:visible").count(), 1);
  await page.getByLabel("Kink rating").selectOption("4");
  assert.equal(await page.locator("a:visible").count(), 0);
  await page.getByLabel("Kink rating").selectOption("3");
  assert.equal(await page.locator("a:visible").count(), 1);
  await page.getByRole("button", { name: "Remove Tags filter: Rain" }).click();
  await page.getByText("Clear filters").click();
  await page.getByText("Exclude kink", { exact: true }).click();
  await page.getByRole("button", { name: "Silk", exact: true }).click();
  assert.equal(await page.locator("a:visible").innerText(), "Legacy");
});
