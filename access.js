import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer as http } from "node:http";
import { createServer as https } from "node:https";

export function siteServer(config, handler) {
  return config.tls ? https(config.tls, handler) : http(handler);
}
export function settings(role, env = process.env) {
  const origin = env.SITE_ORIGIN;
  const password = env.SITE_PASSWORD_FILE
    ? readFileSync(env.SITE_PASSWORD_FILE, "utf8").trim()
    : env.SITE_PASSWORD;
  const tls =
    env.TLS_CERT_FILE || env.TLS_KEY_FILE
      ? {
          cert: readFileSync(env.TLS_CERT_FILE),
          key: readFileSync(env.TLS_KEY_FILE),
          minVersion: "TLSv1.2",
        }
      : undefined;
  if (!origin && !password && !env.CONTAINER && !tls) return {};
  if (
    !origin ||
    new URL(origin).origin !== origin ||
    !origin.startsWith("https://") ||
    !password ||
    password.length < 20
  )
    throw Error(
      "Configure HTTPS SITE_ORIGIN and a strong SITE_PASSWORD (20+ characters)",
    );
  return {
    origin,
    tls,
    credential:
      "Basic " + Buffer.from(role + ":" + password).toString("base64"),
  };
}
const hash = (s) => createHash("sha256").update(s).digest();
export function allowed(req, res, server, config) {
  const origin = config.origin ?? "http://127.0.0.1:" + server.address().port;
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
  );
  if (
    req.headers.host !== new URL(origin).host ||
    (req.headers.origin !== undefined && req.headers.origin !== origin) ||
    (req.method === "POST" &&
      (req.headers.origin !== origin ||
        req.headers["content-type"] !== "application/json"))
  ) {
    res.writeHead(403).end();
    return false;
  }
  if (
    config.credential &&
    !timingSafeEqual(
      hash(req.headers.authorization ?? ""),
      hash(config.credential),
    )
  ) {
    res
      .writeHead(401, {
        "WWW-Authenticate": 'Basic realm="Stories", charset="UTF-8"',
      })
      .end();
    return false;
  }
  return true;
}
export function asset(path, res, reader = false) {
  if (
    path !== "/" &&
    path !== "/book.svg" &&
    !/^\/assets\/[\w-]+\.(js|css)$/.test(path)
  )
    return false;
  const data = readFileSync(
    new URL("./dist" + (path === "/" ? "/index.html" : path), import.meta.url),
  );
  res
    .writeHead(200, {
      "Content-Type":
        path === "/"
          ? "text/html; charset=utf-8"
          : path === "/book.svg"
            ? "image/svg+xml"
            : path.endsWith(".js")
              ? "text/javascript"
              : "text/css",
    })
    .end(
      reader && path === "/"
        ? data.toString().replace("<body ", '<body data-reader="true" ')
        : data,
    );
  return true;
}
