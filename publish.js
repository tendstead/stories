import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

export const digest = (html) => createHash("sha256").update(html).digest("hex");

export function destination(dir, mode = "off", origin = "") {
  if (mode === "off") return null;
  let cmd, args, target;
  if (mode === "local" || mode === "nas") {
    const path =
      mode === "nas"
        ? process.env.PUBLIC_DIR || join(dir, "published")
        : join(dir, "rehearsal");
    mkdirSync(path, { recursive: true, mode: 0o700 });
    cmd = "python3";
    args = [
      "-I",
      fileURLToPath(new URL("./deploy/receive.py", import.meta.url)),
      "--rehearse",
      path,
    ];
    target = "local";
    if (mode === "nas") {
      if (!origin.startsWith("https://") || new URL(origin).origin !== origin)
        throw Error("Reader URL required");
      target = origin;
    }
  } else if (mode === "pi") {
    const url = new URL(origin);
    if (url.protocol !== "https:" || url.origin !== origin)
      throw Error("Expected an HTTPS reader origin");
    target = origin;
    cmd = "ssh";
    args = [
      "-F",
      "/dev/null",
      "-T",
      "-o",
      "BatchMode=yes",
      "-o",
      "IdentitiesOnly=yes",
      "-o",
      "StrictHostKeyChecking=yes",
      "-o",
      "ConnectTimeout=8",
      "-o",
      "ForwardAgent=no",
      "-o",
      "UserKnownHostsFile=" + join(dir, "known_hosts"),
      "-i",
      join(dir, "upload_key"),
      "stories-upload@gutenberg.local",
    ];
  } else throw Error("Unknown publisher mode");
  return {
    target,
    pi: mode === "pi",
    transfer(payload) {
      return new Promise((resolve, reject) => {
        const stats = ["feedback", "feedback_batch"].includes(
          payload.operation,
        );
        const child = spawn(cmd, args, {
          stdio: ["pipe", "pipe", "ignore"],
          timeout: stats ? 60000 : 30000,
          killSignal: "SIGKILL",
        });
        let ack = "";
        child.on("error", reject);
        child.stdin.on("error", reject);
        child.stdout.on("data", (data) => {
          ack += data;
          if (ack.length > (stats ? 4000000 : 128)) child.kill("SIGKILL");
        });
        child.on("close", (code) => {
          if (code === 0 && stats) {
            try {
              return resolve(JSON.parse(ack));
            } catch {
              return reject(Error("Invalid statistics"));
            }
          }
          const expected =
            payload.operation === "password"
              ? "updated"
              : payload.operation === "withdraw"
                ? "removed"
                : payload.digest;
          if (code === 0 && ack.trim() === expected) resolve();
          else reject(Error("Missing publication acknowledgement"));
        });
        child.stdin.end(JSON.stringify(payload));
      });
    },
  };
}
