import { test } from "node:test";
import { once } from "node:events";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import { monitor } from "./metrics.js";
test("separate listener with bounded labels", async (t) => {
  const app = createServer((req, res) => res.writeHead(404).end());
  assert.equal(monitor(app, ""), undefined);
  assert.equal(monitor(app, "0.0.0.0:0"), undefined);
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  t.after(() => app.close());
  const metrics = monitor(app, "127.0.0.1:0");
  await once(metrics, "listening");
  const url = (server) => "http://127.0.0.1:" + server.address().port;
  await fetch(url(app) + "/api/secret?q=private");
  assert.equal((await fetch(url(app) + "/metrics")).status, 404);
  const text = await (await fetch(url(metrics) + "/metrics")).text();
  assert.match(
    text,
    /tendstead_http_requests_total\{[^}]*route="api"[^}]*\} 1/,
  );
  assert.doesNotMatch(text, /secret|private/);
});
