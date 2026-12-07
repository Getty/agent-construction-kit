// `bun run build`: bundle src/ack.ts and src/upgrade.ts into the committed dist/ack.js and
// dist/upgrade.js (`bun scripts/build.ts <folder>` writes them into another folder instead).
import { resolve } from "node:path";
import { build, distDir } from "./bundle.ts";

const outDir = process.argv[2] ? resolve(process.argv[2]) : distDir;
for (const f of await build(outDir)) console.log(`built ${f}`);
