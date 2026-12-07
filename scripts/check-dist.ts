// `bun run check-dist`: fail if a committed bundle in dist/ is stale. Rebuilds every bundle
// with the running Bun into a temp folder and compares each byte for byte with the committed
// one. Only the pinned Bun (package.json gettyBun.bunVersion) builds the committed bytes.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BUNDLES, build, distDir, projectRoot } from "./bundle.ts";

const pinned = (JSON.parse(readFileSync(join(projectRoot, "package.json"), "utf8")) as { gettyBun?: { bunVersion?: string } }).gettyBun?.bunVersion;
if (Bun.version !== pinned) {
  console.error(`check-dist: running Bun ${Bun.version}, but package.json gettyBun.bunVersion pins ${pinned}. Run it with the pinned Bun: another version builds other bytes.`);
  process.exit(1);
}
const missing = BUNDLES.filter((b) => !existsSync(join(distDir, b.name)));
if (missing.length) {
  console.error(`check-dist: ${missing.map((b) => `dist/${b.name}`).join(", ")} ${missing.length > 1 ? "are" : "is"} missing. Run \`bun run build\`.`);
  process.exit(1);
}
const dir = mkdtempSync(join(tmpdir(), "ack-check-dist-"));
const stale: string[] = [];
try {
  await build(dir);
  for (const b of BUNDLES) {
    if (!readFileSync(join(dir, b.name)).equals(readFileSync(join(distDir, b.name)))) stale.push(`dist/${b.name}`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
if (stale.length) {
  console.error(`check-dist: ${stale.join(", ")} ${stale.length > 1 ? "are" : "is"} out of date. Run \`bun run build\` and commit the result.`);
  process.exit(1);
}
console.log(`check-dist: ${BUNDLES.map((b) => `dist/${b.name}`).join(" and ")} are up to date.`);
