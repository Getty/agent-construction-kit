// The one network touch of the home analyzer, and only after `--read ollama`: a GET of
// http://127.0.0.1:PORT/api/tags, which lists the models a local Ollama holds. It asks the
// loopback address only (the host is fixed here, never taken from input), over a raw socket
// so that no proxy variable can redirect it, within 300 ms in all, and keeps the model names
// and nothing else of the answer. The scan is synchronous, so the request runs in a short child
// of the same runtime that prints the names, one per line.
import { spawnSync } from "node:child_process";

export const OLLAMA_PORT = 11434;
const NAME = /^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,99}$/;

const CHILD = `
const net = require("node:net");
const port = Number(process.env.ACK_PROBE_PORT);
const done = (code) => process.exit(code);
const timer = setTimeout(() => done(1), 300);
let buf = "";
const s = net.connect({ host: "127.0.0.1", port });
s.on("error", () => done(1));
s.on("connect", () => s.write("GET /api/tags HTTP/1.0\\r\\nHost: 127.0.0.1\\r\\nConnection: close\\r\\n\\r\\n"));
s.on("data", (d) => { buf += d.toString("utf8"); if (buf.length > 1048576) done(1); });
s.on("end", () => {
  clearTimeout(timer);
  const i = buf.indexOf("\\r\\n\\r\\n");
  if (!/^HTTP\\/1\\.[01] 200/.test(buf) || i < 0) return done(1);
  try {
    const v = JSON.parse(buf.slice(i + 4));
    for (const m of Array.isArray(v.models) ? v.models : []) if (m && typeof m.name === "string") console.log(m.name);
    done(0);
  } catch { done(1); }
});
`;

/** The names of the local Ollama's models, or null when nothing answers within the time. */
export function probeOllama(port: number = OLLAMA_PORT): string[] | null {
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  const r = spawnSync(process.execPath, ["-e", CHILD], {
    // a bare environment: no proxy can apply, and nothing of the caller's reaches the child
    env: { NO_PROXY: "*", no_proxy: "*", ACK_PROBE_PORT: String(port) },
    encoding: "utf8",
    timeout: 3000,
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 1024 * 1024,
  });
  if (r.status !== 0 || typeof r.stdout !== "string") return null;
  const names = r.stdout.split("\n").map((l) => l.trim()).filter((l) => NAME.test(l));
  return [...new Set(names)].slice(0, 100);
}
