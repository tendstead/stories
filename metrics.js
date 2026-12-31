import { createServer } from "node:http";
import { isIPv4 } from "node:net";
import { Registry, Counter, Gauge, Histogram } from "@prometheus-io/client";

export function monitor(server, address) {
  if (!address) return;
  const [host, port, ...extra] = address.split(":");
  if (
    extra.length ||
    !isIPv4(host) ||
    !/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) ||
    !/^\d{1,5}$/.test(port) ||
    Number(port) > 65535
  ) {
    console.warn("Private metrics listener unavailable");
    return;
  }
  const registry = new Registry();
  const registers = [registry];
  const labelNames = ["method", "route"];
  const active = new Gauge({
    name: "tendstead_http_requests_in_flight",
    help: "Active requests",
    registers,
  });
  const requests = new Counter({
    name: "tendstead_http_requests_total",
    help: "Completed requests",
    registers,
    labelNames: [...labelNames, "status_class"],
  });
  const latency = new Histogram({
    name: "tendstead_http_request_duration_seconds",
    help: "Request duration",
    labelNames,
    registers,
  });
  const listener = createServer(async (req, res) => {
    if (req.method !== "GET" || req.url !== "/metrics") {
      res.writeHead(404).end();
      return;
    }
    try {
      const text = await registry.metrics();
      res.writeHead(200, { "Content-Type": registry.contentType }).end(text);
    } catch {
      res.writeHead(503).end();
    }
  });
  function observe(req, res) {
    const method = [
      "GET",
      "POST",
      "PUT",
      "DELETE",
      "PATCH",
      "HEAD",
      "OPTIONS",
    ].includes(req.method)
      ? req.method
      : "OTHER";
    const route = req.url?.startsWith("/api/") ? "api" : "site";
    const stop = latency.startTimer({ method, route });
    active.inc();
    res.once("close", () => {
      active.dec();
      stop();
      if (res.writableFinished)
        requests.inc({
          method,
          route,
          status_class: Math.floor(res.statusCode / 100) + "xx",
        });
    });
  }
  listener.on("error", () => {
    server.off("request", observe);
    console.warn("Private metrics listener unavailable");
  });
  listener.listen(Number(port), host, () =>
    server.prependListener("request", observe),
  );
  server.once("close", () => listener.close());
  return listener;
}
