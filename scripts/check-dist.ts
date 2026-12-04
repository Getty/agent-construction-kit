// `bun run check-dist`: fail if the committed dist/ack.js is stale. Rebuilds the bundle
// with the running Bun into a temp file and compares it byte for byte with the committed
// one. Only the pinned Bun (package.json gettyBun.bunVersion) builds the committed bytes.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, distPath, projectRoot } from "./bundle.ts";

const pinned = (JSON.parse(readFileSync(join(projectRoot, "package.json"), "utf8")) as { gettyBun?: { bunVersion?: string } }).gettyBun?.bunVersion;
if (Bun.version !== pinned) {
  console.error(`check-dist: running Bun ${Bun.version}, but package.json gettyBun.bunVersion pins ${pinned}. Run it with the pinned Bun: another version builds other bytes.`);
  process.exit(1);
}
let committed: Buffer;
try {
  committed = readFileSync(distPath);
} catch {
  console.error("check-dist: dist/ack.js is missing. Run `bun run build`.");
  process.exit(1);
}
const dir = mkdtempSync(join(tmpdir(), "ack-check-dist-"));
let fresh: Buffer;
try {
  const outfile = join(dir, "ack.js");
  await build(outfile);
  fresh = readFileSync(outfile);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
if (!fresh.equals(committed)) {
  console.error("check-dist: dist/ack.js is out of date. Run `bun run build` and commit the result.");
  process.exit(1);
}
console.log("check-dist: dist/ack.js is up to date.");
